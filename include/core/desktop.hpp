#pragma once

#include <QString>
#include <QStringList>
#include <QtGlobal>

namespace Desktop {

/// Whether the session runs under a tiling compositor (Hyprland, Sway, i3,
/// niri, river), where there is no desktop to stick a widget on and the
/// compositor decides the size and place of every window.
///
/// There Tagoror is always an ordinary window (app mode, whatever the
/// preference says): no dock, no minimise or maximise (the compositor has
/// neither, or does them with its own keys) and only the close button, which
/// sends it to the background as Discord does. The preference is left as it
/// was, so the same notes.json on a regular desktop still opens as a widget.
///
/// Read from the environment, which XWayland clients inherit too; worked out
/// once, since the session does not change under a running process.
inline bool tiling() {
    static const bool on = [] {
#ifdef Q_OS_LINUX
        if (!qEnvironmentVariableIsEmpty("HYPRLAND_INSTANCE_SIGNATURE") ||
            !qEnvironmentVariableIsEmpty("SWAYSOCK") ||
            !qEnvironmentVariableIsEmpty("I3SOCK") ||
            !qEnvironmentVariableIsEmpty("NIRI_SOCKET"))
            return true;
        const QStringList desktops = qEnvironmentVariable("XDG_CURRENT_DESKTOP").split(':');
        for (const QString &d : desktops)
            for (const char *name : {"Hyprland", "sway", "i3", "niri", "river"})
                if (d.compare(QLatin1String(name), Qt::CaseInsensitive) == 0) return true;
#endif
        return false;
    }();
    return on;
}

/// Asks a tiling compositor to focus the window of process @p pid, switching to
/// its workspace if it is on another one (what clicking a launcher should do
/// when the app is already open). Qt's activateWindow() is not enough there:
/// Hyprland ignores an XWayland window that asks for focus (misc:focus_on_activate
/// is off by default) and Sway/i3 only mark it urgent.
///
/// Hyprland through its socket, Sway and i3 through their own command. False
/// when there is no compositor to ask or it found no such window (a Flatpak
/// sees another pid), so the caller can fall back to remapping the window.
bool focusWindow(qint64 pid);

}  // namespace Desktop
