#pragma once

#include <QLayout>
#include <QList>
#include <QStyle>
#include <QWidget>

/// Lays its widgets out left to right and wraps to a new row when the next one
/// does not fit: the tag chips (1.3.15). A grid with a fixed number of columns
/// made every column as wide as its longest tag, and three long ones widened
/// the whole form past its dialog.
///
/// It never asks for more width than one item, and an item wider than the row
/// is narrowed to it (its text clips): what it holds must not widen its parent
/// (see *Card widths* in CLAUDE.md).
class FlowLayout : public QLayout {
public:
    explicit FlowLayout(QWidget *parent = nullptr, int spacing = 5) : QLayout(parent) {
        setContentsMargins(0, 0, 0, 0);
        setSpacing(spacing);
    }
    ~FlowLayout() override {
        while (QLayoutItem *item = takeAt(0)) delete item;
    }

    void addItem(QLayoutItem *item) override { m_items.append(item); }
    int count() const override { return int(m_items.size()); }
    QLayoutItem *itemAt(int index) const override { return m_items.value(index); }
    QLayoutItem *takeAt(int index) override {
        return index >= 0 && index < m_items.size() ? m_items.takeAt(index) : nullptr;
    }

    Qt::Orientations expandingDirections() const override { return {}; }
    bool hasHeightForWidth() const override { return true; }
    int heightForWidth(int width) const override { return arrange(QRect(0, 0, width, 0), false); }

    void setGeometry(const QRect &rect) override {
        QLayout::setGeometry(rect);
        arrange(rect, true);
    }

    QSize sizeHint() const override {
        // One row of everything: what it would like, not what it needs.
        const QMargins m = contentsMargins();
        int w = 0, h = 0;
        for (QLayoutItem *item : m_items) {
            if (item->isEmpty()) continue;
            const QSize s = item->sizeHint();
            w += (w ? spacing() : 0) + s.width();
            h = qMax(h, s.height());
        }
        return QSize(w + m.left() + m.right(), h + m.top() + m.bottom());
    }

    QSize minimumSize() const override {
        const QMargins m = contentsMargins();
        int h = 0;
        for (QLayoutItem *item : m_items)
            if (!item->isEmpty()) h = qMax(h, item->sizeHint().height());
        return QSize(24 + m.left() + m.right(), h + m.top() + m.bottom());
    }

private:
    /// Places the items in @p rect (or only measures, with @p apply false) and
    /// returns the height they take.
    int arrange(const QRect &rect, bool apply) const {
        const QMargins m = contentsMargins();
        const QRect area = rect.adjusted(m.left(), m.top(), -m.right(), -m.bottom());
        int x = area.x(), y = area.y(), rowHeight = 0;
        for (QLayoutItem *item : m_items) {
            if (item->isEmpty()) continue;
            QSize s = item->sizeHint();
            s.setWidth(qMin(s.width(), qMax(1, area.width())));
            if (x > area.x() && x + s.width() > area.right() + 1) {
                x = area.x();
                y += rowHeight + spacing();
                rowHeight = 0;
            }
            if (apply) item->setGeometry(QRect(QPoint(x, y), s));
            x += s.width() + spacing();
            rowHeight = qMax(rowHeight, s.height());
        }
        return y + rowHeight - rect.y() + m.bottom();
    }

    QList<QLayoutItem *> m_items;
};
