#include "ui/popup.hpp"

#include <QApplication>
#include <QEnterEvent>
#include <QGuiApplication>
#include <QFrame>
#include <QGraphicsDropShadowEffect>
#include <QGridLayout>
#include <QKeyEvent>
#include <QHBoxLayout>
#include <QLabel>
#include <QLineEdit>
#include <QMouseEvent>
#include <QPainter>
#include <QScreen>
#include <QScrollArea>
#include <QScrollBar>
#include <QScrollBar>
#include <QTimer>
#include <QToolButton>
#include <QVBoxLayout>
#include <memory>

#include "core/lang.hpp"
#include "ui/datetimepicker.hpp"
#include "ui/keynav.hpp"

namespace {

constexpr int kShadowMargin = 18;   ///< Room around the frame for the shadow.
constexpr int kRowWidth = 226;

/// Menu row: icon, title and optional subtitle. Painted by hand rather than a
/// QToolButton to allow two lines of text and a rounded highlight.
class PopupRow : public QWidget {
public:
    PopupRow(const QIcon &icon, const QString &title, const QString &subtitle,
             std::function<void()> onClick, QWidget *parent = nullptr,
             const QString &hint = QString())
        : QWidget(parent), m_icon(icon), m_title(title), m_sub(subtitle), m_hint(hint),
          m_click(std::move(onClick)) {
        setCursor(Qt::PointingHandCursor);
        setAttribute(Qt::WA_Hover);
        setMouseTracking(true);
        keynav::activatable(this, [this] { if (m_click) m_click(); });
    }

    QSize sizeHint() const override {
        return QSize(kRowWidth, m_sub.isEmpty() ? 30 : 40);
    }
    /// Never squeezed shorter: in addSearchList()'s scrolled list the rows
    /// would be crushed into the visible height instead of scrolling.
    QSize minimumSizeHint() const override { return QSize(24, sizeHint().height()); }

protected:
    void enterEvent(QEnterEvent *) override { m_hover = true;  update(); }
    void leaveEvent(QEvent *) override      { m_hover = false; update(); }

    /// Walked to with the arrows inside a scrolled list: it scrolls into view.
    void focusInEvent(QFocusEvent *e) override {
        QWidget::focusInEvent(e);
        for (QWidget *w = parentWidget(); w; w = w->parentWidget())
            if (auto *scroll = qobject_cast<QScrollArea *>(w)) {
                scroll->ensureWidgetVisible(this, 0, 0);
                break;
            }
        update();
    }

    void mouseReleaseEvent(QMouseEvent *e) override {
        if (e->button() == Qt::LeftButton && rect().contains(e->position().toPoint()) && m_click)
            m_click();
    }

    void paintEvent(QPaintEvent *) override {
        QPainter p(this);
        p.setRenderHint(QPainter::Antialiasing);

        // Keyboard focus looks like hover plus a border, so the arrows can be followed
        // without two different highlights.
        if (m_hover || keynav::showsFocus(this)) {
            p.setPen(keynav::showsFocus(this) ? QPen(QColor(255, 255, 255, 70), 1) : QPen(Qt::NoPen));
            p.setBrush(QColor(255, 255, 255, 20));
            p.drawRoundedRect(QRectF(rect()).adjusted(0.5, 0.5, -0.5, -0.5), 8, 8);
        }

        const int iconX = 9;
        m_icon.paint(&p, QRect(iconX, (height() - 16) / 2, 16, 16));

        const int textX = iconX + 16 + 10;
        QFont f = font();
        // The shortcut, right-aligned in the dim mono of the design's hints.
        int hintW = 0;
        if (!m_hint.isEmpty()) {
            QFont mono = f;
            mono.setFamily("IBM Plex Mono");
            mono.setStyleHint(QFont::Monospace);
            mono.setPixelSize(10);
            p.setFont(mono);
            p.setPen(QColor("#636872"));
            hintW = QFontMetrics(mono).horizontalAdvance(m_hint) + 8;
            p.drawText(QRect(0, 0, width() - 10, height()), Qt::AlignVCenter | Qt::AlignRight, m_hint);
        }
        if (m_sub.isEmpty()) {
            f.setPixelSize(12);
            p.setFont(f);
            p.setPen(QColor(Theme::fg()));
            p.drawText(QRect(textX, 0, width() - textX - 10 - hintW, height()),
                       Qt::AlignVCenter | Qt::AlignLeft, m_title);
        } else {
            f.setPixelSize(12);
            f.setWeight(QFont::DemiBold);
            p.setFont(f);
            p.setPen(QColor(Theme::fg()));
            p.drawText(QRect(textX, 5, width() - textX - 10, 15),
                       Qt::AlignVCenter | Qt::AlignLeft, m_title);

            f.setPixelSize(10);
            f.setWeight(QFont::Normal);
            p.setFont(f);
            p.setPen(QColor(Theme::muted()));
            p.drawText(QRect(textX, 20, width() - textX - 10, 14),
                       Qt::AlignVCenter | Qt::AlignLeft, m_sub);
        }
    }

private:
    QIcon m_icon;
    QString m_title;
    QString m_sub;
    QString m_hint;
    std::function<void()> m_click;
    bool m_hover = false;
};

/// The scrolled rows of addSearchList(). Up and Down are left to the popup,
/// which walks the rows with them; a plain QScrollArea would take them to
/// scroll and the focus would stay where it was.
class RowScroll : public QScrollArea {
public:
    using QScrollArea::QScrollArea;

protected:
    void keyPressEvent(QKeyEvent *e) override {
        if (e->key() == Qt::Key_Up || e->key() == Qt::Key_Down) {
            e->ignore();
            return;
        }
        QScrollArea::keyPressEvent(e);
    }
};

} // namespace

Popup::Popup(const Theme &theme, QWidget *anchor, Surface surface)
    : QWidget(anchor, Qt::Popup | Qt::FramelessWindowHint | Qt::NoDropShadowWindowHint),
      m_theme(theme) {
    if (surface == Opaque) m_theme.opacity = 100;
    setAttribute(Qt::WA_TranslucentBackground);
    setAttribute(Qt::WA_DeleteOnClose);

    auto *outer = new QVBoxLayout(this);
    outer->setContentsMargins(kShadowMargin, kShadowMargin, kShadowMargin, kShadowMargin);

    m_shell = new QFrame;
    m_shell->setObjectName("popupShell");
    outer->addWidget(m_shell);

    auto *shadow = new QGraphicsDropShadowEffect(m_shell);
    shadow->setBlurRadius(44);
    shadow->setOffset(0, 12);
    shadow->setColor(QColor(0, 0, 0, 170));
    m_shell->setGraphicsEffect(shadow);

    m_col = new QVBoxLayout(m_shell);
    m_col->setContentsMargins(6, 6, 6, 6);
    m_col->setSpacing(1);

    // The popup is a window of its own: it needs the stylesheet itself so that
    // #popupShell takes the theme's background.
    setStyleSheet(m_theme.sheet());
}

void Popup::addHeader(const QString &text) {
    auto *l = new QLabel(text.toUpper());
    l->setObjectName("popupHeader");
    m_col->addWidget(l);
}

void Popup::addItem(const QString &iconKind, const QString &title,
                    const QString &subtitle, std::function<void()> action) {
    const QColor tint = iconKind == "trash" ? QColor("#ff7a6b") : QColor(Theme::muted());
    auto *row = new PopupRow(paintIcon(iconKind, tint), title, subtitle,
                             [this, action] { run(action); });
    m_col->addWidget(row);
}

void Popup::addShortcutItem(const QString &iconKind, const QString &title,
                            const QString &shortcut, std::function<void()> action) {
    const QColor tint = iconKind == "trash" ? QColor("#ff7a6b") : QColor(Theme::muted());
    auto *row = new PopupRow(paintIcon(iconKind, tint), title, QString(),
                             [this, action] { run(action); }, nullptr, shortcut);
    m_col->addWidget(row);
}

void Popup::addColorItem(const QColor &dot, const QString &title, const QString &subtitle,
                         std::function<void()> action) {
    auto *row = new PopupRow(paintIcon("glyph-dot", dot), title, subtitle,
                             [this, action] { run(action); });
    m_col->addWidget(row);
}

void Popup::addEditor(const QString &placeholder, const QString &text,
                      std::function<void(const QString &)> commit) {
    auto *host = new QWidget;
    auto *l = new QHBoxLayout(host);
    l->setContentsMargins(7, 4, 7, 5);

    auto *edit = new QLineEdit(text);
    edit->setObjectName("popupEdit");
    edit->setPlaceholderText(placeholder);
    edit->setFixedWidth(kRowWidth - 14);
    edit->selectAll();

    QObject::connect(edit, &QLineEdit::returnPressed, this, [this, edit, commit] {
        const QString value = edit->text().trimmed();
        run([value, commit] { if (commit) commit(value); });
    });

    l->addWidget(edit);
    m_col->addWidget(host);
    QTimer::singleShot(0, edit, qOverload<>(&QWidget::setFocus));
}

void Popup::addFields(const QStringList &placeholders, const QStringList &values,
                      std::function<void(const QStringList &)> commit) {
    auto *host = new QWidget;
    auto *l = new QVBoxLayout(host);
    l->setContentsMargins(7, 4, 7, 5);
    l->setSpacing(4);

    QList<QLineEdit *> edits;
    for (int i = 0; i < placeholders.size(); ++i) {
        auto *edit = new QLineEdit(values.value(i));
        edit->setObjectName("popupEdit");
        edit->setPlaceholderText(placeholders.at(i));
        edit->setFixedWidth(kRowWidth - 14);
        edits.append(edit);
        l->addWidget(edit);
    }

    // Connected once all exist: Enter in any of them confirms the set.
    for (QLineEdit *edit : edits) {
        QObject::connect(edit, &QLineEdit::returnPressed, this, [this, edits, commit] {
            QStringList out;
            for (QLineEdit *e : edits) out << e->text().trimmed();
            run([out, commit] { if (commit) commit(out); });
        });
    }

    m_col->addWidget(host);
    if (!edits.isEmpty()) {
        edits.first()->selectAll();
        QTimer::singleShot(0, edits.first(), qOverload<>(&QWidget::setFocus));
    }
}

void Popup::addIconChoice(const QStringList &iconKinds, const QStringList &tips, int chosen,
                          std::function<void(int)> action) {
    auto *host = new QWidget;
    auto *row = new QHBoxLayout(host);
    row->setContentsMargins(7, 3, 7, 4);
    row->setSpacing(4);
    for (int i = 0; i < iconKinds.size(); ++i) {
        auto *chip = new QToolButton;
        chip->setObjectName("popupChip");
        chip->setIcon(paintIcon(iconKinds.at(i), i == chosen ? m_theme.accent
                                                             : QColor(Theme::fg()), 16));
        chip->setIconSize(QSize(16, 16));
        chip->setToolTip(tips.value(i));
        chip->setCursor(Qt::PointingHandCursor);
        chip->setProperty("chosen", i == chosen);
        chip->setFixedSize(28, 26);
        QObject::connect(chip, &QToolButton::clicked, this, [this, i, action] {
            run([i, action] { if (action) action(i); });
        });
        row->addWidget(chip);
    }
    row->addStretch();
    m_col->addWidget(host);
}

void Popup::addSearchList(const QString &placeholder, const QStringList &options,
                          const QString &createLabel, std::function<void(const QString &)> pick,
                          bool stayOpen) {
    // Every match is listed; past this many rows they scroll (1.3.15: before,
    // the ninth and later could only be reached by typing).
    static constexpr int kShown = 8;
    static constexpr int kRowStep = 30 + 1;   // PopupRow's height and the spacing

    auto *host = new QWidget;
    auto *l = new QHBoxLayout(host);
    l->setContentsMargins(7, 4, 7, 5);
    auto *edit = new QLineEdit;
    edit->setObjectName("popupEdit");
    edit->setPlaceholderText(placeholder);
    edit->setClearButtonEnabled(true);
    edit->setFixedWidth(kRowWidth - 14);
    l->addWidget(edit);
    m_col->addWidget(host);

    auto *scroll = new RowScroll;
    scroll->setObjectName("popupScroll");
    scroll->setFrameShape(QFrame::NoFrame);
    scroll->setWidgetResizable(true);
    scroll->setHorizontalScrollBarPolicy(Qt::ScrollBarAlwaysOff);
    scroll->setFocusPolicy(Qt::NoFocus);
    scroll->setFixedWidth(kRowWidth);
    // Transparent over the shell, the theme's way (#scrollViewport, #listHost).
    scroll->viewport()->setAutoFillBackground(false);
    scroll->viewport()->setObjectName("scrollViewport");
    auto *list = new QWidget;
    list->setObjectName("listHost");
    auto *rows = new QVBoxLayout(list);
    rows->setContentsMargins(0, 0, 0, 0);
    rows->setSpacing(1);
    rows->setAlignment(Qt::AlignTop);
    scroll->setWidget(list);
    m_col->addWidget(scroll);

    // Picked ones leave the list when it stays open.
    auto left = std::make_shared<QStringList>(options);
    // What Enter picks: the first row shown.
    auto first = std::make_shared<std::function<void()>>();
    auto rebuild = std::make_shared<std::function<void()>>();
    const auto choose = [this, pick, stayOpen, left, edit, rebuild, scroll](const QString &value) {
        if (!stayOpen) {
            run([value, pick] { if (pick) pick(value); });
            return;
        }
        // After the click: the rebuild deletes the row that was clicked.
        QTimer::singleShot(0, this, [value, pick, left, edit, rebuild, scroll] {
            if (pick) pick(value);
            left->removeIf([&value](const QString &o) {
                return o.compare(value, Qt::CaseInsensitive) == 0;
            });
            if (edit->text().isEmpty()) {
                // Picking down the list leaves it where it was, not back at the top.
                const int at = scroll->verticalScrollBar()->value();
                (*rebuild)();
                QTimer::singleShot(0, scroll, [scroll, at] { scroll->verticalScrollBar()->setValue(at); });
            } else {
                edit->clear();             // rebuilds through textChanged
            }
            edit->setFocus();
        });
    };
    *rebuild = [this, rows, edit, left, createLabel, first, choose, scroll, list] {
        while (QLayoutItem *it = rows->takeAt(0)) {
            if (QWidget *w = it->widget()) {
                w->hide();
                w->deleteLater();
            }
            delete it;
        }
        *first = nullptr;
        const QString text = edit->text().simplified();
        // The exact match first, then the rest in their order.
        QStringList found;
        bool exact = false;
        for (const QString &o : std::as_const(*left)) {
            if (!text.isEmpty() && !o.contains(text, Qt::CaseInsensitive)) continue;
            if (o.compare(text, Qt::CaseInsensitive) == 0) {
                exact = true;
                found.prepend(o);
            } else {
                found << o;
            }
        }
        const QColor muted(Theme::muted());
        for (int i = 0; i < found.size(); ++i) {
            const QString o = found.at(i);
            rows->addWidget(new PopupRow(paintIcon("tag", muted), o, QString(),
                                         [choose, o] { choose(o); }));
            if (i == 0) *first = [choose, o] { choose(o); };
        }
        int count = int(found.size());
        if (!text.isEmpty() && !exact && !createLabel.isEmpty()) {
            rows->addWidget(new PopupRow(paintIcon("plus", m_theme.accent), createLabel.arg(text),
                                         QString(), [choose, text] { choose(text); }));
            if (!*first) *first = [choose, text] { choose(text); };
            ++count;
        }
        // The popup follows its rows: shorter as they are filtered out, never
        // taller than kShown of them.
        const int shown = qMin(count, kShown);
        scroll->setFixedHeight(shown > 0 ? shown * kRowStep - 1 : 0);
        scroll->setVisible(shown > 0);
        scroll->verticalScrollBar()->setValue(0);
        list->adjustSize();
        if (isVisible()) QTimer::singleShot(0, this, [this] { fitToRows(); });
    };
    (*rebuild)();
    QObject::connect(edit, &QLineEdit::textChanged, this, [rebuild] { (*rebuild)(); });
    QObject::connect(edit, &QLineEdit::returnPressed, this, [first] {
        if (*first) (*first)();
    });
    QTimer::singleShot(0, edit, qOverload<>(&QWidget::setFocus));
}

void Popup::addText(const QString &text) {
    auto *l = new QLabel(text);
    l->setObjectName("popupText");
    l->setWordWrap(true);
    l->setMinimumWidth(24);   // see *Card widths*: the text must not impose its width
    l->setContentsMargins(10, 2, 10, 6);
    m_col->addWidget(l);
}

void Popup::addChoice(const QStringList &labels, int chosen,
                      std::function<void(int)> action) {
    addChips(labels, {}, QString(), std::move(action));

    // The last widget added is the chip grid addChips() just built: the chosen
    // one is marked on it instead of duplicating the construction.
    QWidget *host = m_col->itemAt(m_col->count() - 1)->widget();
    if (!host) return;
    const QList<QToolButton *> chips = host->findChildren<QToolButton *>();
    for (int i = 0; i < chips.size(); ++i) chips.at(i)->setProperty("chosen", i == chosen);
}

void Popup::addNameColor(const QString &placeholder, const QString &name,
                         const QList<QColor> &colors, int chosen,
                         const QString &customPlaceholder, const QColor &custom,
                         std::function<void(const QString &, const QColor &)> commit) {
    constexpr int kPerRow = 5;

    auto *host = new QWidget;
    auto *l = new QVBoxLayout(host);
    l->setContentsMargins(7, 4, 7, 5);
    l->setSpacing(6);

    auto *edit = new QLineEdit(name);
    edit->setObjectName("popupEdit");
    edit->setPlaceholderText(placeholder);
    edit->setFixedWidth(kRowWidth - 14);
    edit->selectAll();
    l->addWidget(edit);

    auto *grid = new QGridLayout;
    grid->setSpacing(4);
    for (int i = 0; i < colors.size(); ++i) {
        auto *chip = new QToolButton;
        chip->setObjectName("popupChip");
        chip->setProperty("chosen", i == chosen);
        chip->setCursor(Qt::PointingHandCursor);
        chip->setFixedHeight(26);
        chip->setSizePolicy(QSizePolicy::Expanding, QSizePolicy::Fixed);
        QPixmap dot(28, 28);
        dot.fill(Qt::transparent);
        QPainter p(&dot);
        p.setRenderHint(QPainter::Antialiasing);
        p.setPen(Qt::NoPen);
        p.setBrush(colors.at(i));
        p.drawRoundedRect(QRectF(4, 4, 20, 20), 6, 6);
        p.end();
        dot.setDevicePixelRatio(2);
        chip->setIcon(QIcon(dot));
        chip->setIconSize(QSize(14, 14));
        const QColor color = colors.at(i);
        QObject::connect(chip, &QToolButton::clicked, this, [this, edit, color, commit] {
            const QString value = edit->text().trimmed();
            run([value, color, commit] { if (commit) commit(value, color); });
        });
        grid->addWidget(chip, i / kPerRow, i % kPerRow);
    }
    l->addLayout(grid);

    // Any other colour: typed, with a sample that follows it.
    auto *row = new QHBoxLayout;
    row->setContentsMargins(0, 0, 0, 0);
    row->setSpacing(6);
    auto *sample = new QLabel;
    sample->setFixedSize(26, 26);
    auto *hex = new QLineEdit(custom.isValid() ? custom.name() : QString());
    hex->setObjectName("popupEdit");
    hex->setPlaceholderText(customPlaceholder);
    hex->setFixedWidth(kRowWidth - 14 - 26 - 6);
    const auto paintSample = [sample, hex] {
        const QColor c(hex->text().trimmed());
        QPixmap dot(52, 52);
        dot.fill(Qt::transparent);
        QPainter p(&dot);
        p.setRenderHint(QPainter::Antialiasing);
        if (c.isValid()) {
            p.setPen(Qt::NoPen);
            p.setBrush(c);
        } else {
            // Nothing valid yet: an empty outline where the colour will go.
            p.setPen(QPen(QColor(255, 255, 255, 70), 2, Qt::DashLine));
            p.setBrush(Qt::NoBrush);
        }
        p.drawRoundedRect(QRectF(7, 7, 38, 38), 11, 11);
        p.end();
        dot.setDevicePixelRatio(2);
        sample->setPixmap(dot);
    };
    paintSample();
    QObject::connect(hex, &QLineEdit::textChanged, sample, paintSample);
    row->addWidget(sample);
    row->addWidget(hex);
    row->addStretch();
    l->addLayout(row);

    // Enter in either field: the typed colour if it is one, else the marked swatch.
    const QColor marked = colors.value(chosen);
    const auto confirm = [this, edit, hex, marked, commit] {
        const QString value = edit->text().trimmed();
        const QColor typed(hex->text().trimmed());
        const QColor color = typed.isValid() ? typed : marked;
        run([value, color, commit] { if (commit) commit(value, color); });
    };
    QObject::connect(edit, &QLineEdit::returnPressed, this, confirm);
    QObject::connect(hex, &QLineEdit::returnPressed, this, confirm);

    m_col->addWidget(host);
    QTimer::singleShot(0, edit, qOverload<>(&QWidget::setFocus));
}

void Popup::addChips(const QStringList &labels, const QList<bool> &muted,
                     const QString &mutedTip, std::function<void(int)> action) {
    constexpr int kPerRow = 3;

    auto *host = new QWidget;
    auto *grid = new QGridLayout(host);
    grid->setContentsMargins(7, 3, 7, 4);
    grid->setSpacing(4);

    for (int i = 0; i < labels.size(); ++i) {
        auto *chip = new QToolButton;
        chip->setObjectName("popupChip");
        chip->setText(labels.at(i));
        chip->setCursor(Qt::PointingHandCursor);
        chip->setProperty("past", muted.value(i, false));
        // What used to be the row subtitle: no room in a chip, but the reason it is
        // dimmed stays at hand.
        if (muted.value(i, false)) chip->setToolTip(mutedTip);
        chip->setFixedHeight(26);
        QObject::connect(chip, &QToolButton::clicked, this, [this, i, action] {
            run([i, action] { if (action) action(i); });
        });
        grid->addWidget(chip, i / kPerRow, i % kPerRow);
    }
    // The last row is often half full: the spare column takes the gap instead of
    // stretching the chips.
    grid->setColumnStretch(kPerRow, 1);
    m_col->addWidget(host);
}

void Popup::addDateTime(const QDateTime &initial, const QList<QPair<QString, QDateTime>> &quick,
                        std::function<void(const QDateTime &)> commit) {
    auto *picker = new DateTimePicker(m_theme, DateTimePicker::DateAndTime, initial, quick);
    picker->onCommit = [this, commit](const QDateTime &when) {
        run([when, commit] { if (commit) commit(when); });
    };
    picker->onCancel = [this] { close(); };
    m_col->addWidget(picker);
    QTimer::singleShot(0, picker->initialFocus(), qOverload<>(&QWidget::setFocus));
}

void Popup::addTime(const QTime &initial, std::function<void(const QTime &)> commit) {
    auto *picker = new DateTimePicker(m_theme, DateTimePicker::TimeOnly,
                                      QDateTime(QDate::currentDate(), initial));
    picker->onCommit = [this, commit](const QDateTime &when) {
        const QTime t = when.time();
        run([t, commit] { if (commit) commit(t); });
    };
    picker->onCancel = [this] { close(); };
    m_col->addWidget(picker);
    QTimer::singleShot(0, picker->initialFocus(), qOverload<>(&QWidget::setFocus));
}

void Popup::addSeparator() {
    auto *line = new QFrame;
    line->setFixedHeight(1);
    line->setStyleSheet(QString("background:%1; border:none;").arg(Theme::line()));
    m_col->addSpacing(3);
    m_col->addWidget(line);
    m_col->addSpacing(3);
}

void Popup::keyPressEvent(QKeyEvent *e) {
    if (e->key() == Qt::Key_Down || e->key() == Qt::Key_Up) {
        focusNextPrevChild(e->key() == Qt::Key_Down);
        return;
    }
    QWidget::keyPressEvent(e);   // Escape closes: QWidget does it for Qt::Popup
}

/// Takes the focus on show (unless a field already did) so arrows and Tab
/// work at once. The first row is not highlighted: opened with the mouse, an
/// unrequested highlight looks like a glitch.
void Popup::showEvent(QShowEvent *e) {
    QWidget::showEvent(e);
    setFocusPolicy(Qt::StrongFocus);
    QTimer::singleShot(0, this, [this] {
        if (!focusWidget() || focusWidget() == this) setFocus(Qt::PopupFocusReason);
    });
}

void Popup::run(const std::function<void()> &action) {
    close();   // WA_DeleteOnClose: this object dies on return to the event loop
    if (action) QTimer::singleShot(0, qApp, action);
}

void Popup::place(const QPoint &globalTopLeft, int minY) {
    adjustSize();
    QPoint pos = globalTopLeft;

    if (QScreen *screen = QGuiApplication::screenAt(pos) ? QGuiApplication::screenAt(pos)
                                                         : QGuiApplication::primaryScreen()) {
        const QRect area = screen->availableGeometry();
        // The shadow margin is not part of the visible menu.
        pos.setX(qBound(area.left() - kShadowMargin, pos.x(),
                        area.right() - width() + kShadowMargin));
        pos.setY(qBound(area.top() - kShadowMargin, pos.y(),
                        area.bottom() - height() + kShadowMargin));

        // With a floor the screen clamp cannot move the menu up. The floor is lifted
        // only if the visible frame would no longer fit below at all: a menu cut off
        // by the screen edge is worse than a badly placed one.
        if (minY != INT_MIN && minY + height() - kShadowMargin <= area.bottom())
            pos.setY(qMax(pos.y(), minY));
    } else if (minY != INT_MIN) {
        pos.setY(qMax(pos.y(), minY));
    }
    move(pos);
    show();
}

void Popup::showUnder(QWidget *anchor) {
    adjustSize();
    // Minus the shadow margin, so the frame sits right under the button.
    const QPoint below = anchor->mapToGlobal(QPoint(0, anchor->height() + 2));
    place(below - QPoint(kShadowMargin, 0) + QPoint(0, -kShadowMargin + 6));
}

void Popup::fitToRows() {
    adjustSize();
    // Opened above its anchor, it shrinks towards it, not away.
    if (m_bottomAt != INT_MIN) move(x(), m_bottomAt - height());
}

void Popup::showBelow(QWidget *anchor) {
    adjustSize();
    // Where there is no room below, above instead, its bottom at the anchor
    // (1.3.15): clamped to the screen it used to cover the button that opened
    // it, and a long list ran off the bottom anyway.
    const QRect a(anchor->mapToGlobal(QPoint(0, 0)), anchor->size());
    QScreen *screen = QGuiApplication::screenAt(a.center());
    if (!screen) screen = QGuiApplication::primaryScreen();
    if (screen) {
        const QRect area = screen->availableGeometry();
        const int frame = height() - 2 * kShadowMargin;   // what is seen of it
        const bool fitsBelow = a.bottom() + 8 + frame <= area.bottom();
        const bool fitsAbove = a.top() - 4 - frame >= area.top();
        if (!fitsBelow && fitsAbove) {
            m_bottomAt = a.top() - 4 + kShadowMargin;
            place(QPoint(a.left() - kShadowMargin, m_bottomAt - height()));
            return;
        }
    }
    const QPoint below = anchor->mapToGlobal(QPoint(0, anchor->height() + 2));
    const QPoint at = below - QPoint(kShadowMargin, 0) + QPoint(0, -kShadowMargin + 6);
    place(at, at.y());
}

void Popup::showAt(const QPoint &globalPos) {
    place(globalPos - QPoint(kShadowMargin, kShadowMargin) + QPoint(4, 4));
}
