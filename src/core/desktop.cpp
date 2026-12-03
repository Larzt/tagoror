#include "core/desktop.hpp"

#include <QLocalSocket>
#include <QProcess>
#include <QStandardPaths>

namespace Desktop {

namespace {

#ifdef Q_OS_LINUX

/// Hyprland's request socket: under XDG_RUNTIME_DIR since 0.40, under /tmp before.
bool hyprland(qint64 pid) {
    const QString sig = qEnvironmentVariable("HYPRLAND_INSTANCE_SIGNATURE");
    if (sig.isEmpty()) return false;

    const QString runtime = qEnvironmentVariable("XDG_RUNTIME_DIR");
    for (const QString &dir : {runtime + "/hypr/" + sig, QStringLiteral("/tmp/hypr/") + sig}) {
        QLocalSocket socket;
        socket.connectToServer(dir + "/.socket.sock");
        if (!socket.waitForConnected(200)) continue;
        socket.write(QStringLiteral("dispatch focuswindow pid:%1").arg(pid).toUtf8());
        socket.waitForBytesWritten(200);
        // "ok", or why not (no window with that pid).
        if (!socket.waitForReadyRead(500)) return false;
        return socket.readAll().trimmed() == "ok";
    }
    return false;
}

/// Sway and i3 share the command; it fails when no window matches.
bool swayOrI3(qint64 pid) {
    QString tool;
    if (!qEnvironmentVariableIsEmpty("SWAYSOCK")) tool = "swaymsg";
    else if (!qEnvironmentVariableIsEmpty("I3SOCK")) tool = "i3-msg";
    if (tool.isEmpty() || QStandardPaths::findExecutable(tool).isEmpty()) return false;
    return QProcess::execute(tool, {QStringLiteral("[pid=%1] focus").arg(pid)}) == 0;
}

#endif  // Q_OS_LINUX

}  // namespace

bool focusWindow(qint64 pid) {
#ifdef Q_OS_LINUX
    return hyprland(pid) || swayOrI3(pid);
#else
    Q_UNUSED(pid);
    return false;
#endif
}

}  // namespace Desktop
