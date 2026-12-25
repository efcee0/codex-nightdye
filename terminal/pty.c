// Native PTY relay. The parent owns the visible terminal. Descriptor 3 is a
// duplicate of the outer terminal used only for reading its current dimensions.
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/ioctl.h>
#include <sys/wait.h>
#include <unistd.h>
#ifdef __linux__
#include <pty.h>
#else
#include <util.h>
#endif

static volatile sig_atomic_t stopping, resized, exited;
static void signal_event(int sig) {
    if (sig == SIGWINCH) resized = 1;
    else if (sig == SIGCHLD) exited = 1;
    else stopping = 1;
}

static struct winsize dimensions(void) {
    struct winsize size = {.ws_row = 25, .ws_col = 80};
    ioctl(3, TIOCGWINSZ, &size);
    if (size.ws_row > 1) size.ws_row--; // Keep one control row for Nightdye.
    return size;
}

static int transfer(int from, int to) {
    unsigned char buf[16384];
    ssize_t size = read(from, buf, sizeof buf);
    if (size < 0 && errno == EINTR) return 1;
    if (size <= 0) return 0;
    for (ssize_t offset = 0; offset < size;) {
        ssize_t n = write(to, buf + offset, size - offset);
        if (n < 0 && errno == EINTR && !stopping) continue;
        if (n <= 0) return 0;
        offset += n;
    }
    return 1;
}

int main(int argc, char **argv) {
    if (argc < 2) return 2;
    struct winsize size = dimensions();
    int master;
    signal(SIGCHLD, signal_event);
    pid_t pid = forkpty(&master, NULL, NULL, &size);
    if (pid < 0) { perror("forkpty"); return 1; }
    if (pid == 0) {
        signal(SIGCHLD, SIG_DFL);
        close(3);
        execvp(argv[1], argv + 1);
        perror("Unable to start Codex");
        _exit(127);
    }
    signal(SIGHUP, signal_event);
    signal(SIGINT, signal_event);
    signal(SIGTERM, signal_event);
    signal(SIGWINCH, signal_event);
    signal(SIGPIPE, SIG_IGN);
    struct pollfd inputs[] = {{master, POLLIN, 0}, {STDIN_FILENO, POLLIN, 0}};
    while (!stopping) {
        if (resized) {
            resized = 0;
            size = dimensions();
            ioctl(master, TIOCSWINSZ, &size);
        }
        int ready = poll(inputs, 2, exited ? 0 : 200);
        if (ready < 0 && errno == EINTR) continue;
        if (ready < 0 || (!ready && exited)) break;
        if (inputs[0].revents && !transfer(master, STDOUT_FILENO)) break;
        if (inputs[1].revents && !transfer(STDIN_FILENO, master)) break;
    }
    close(master);
    int status = 0;
    if (!exited) kill(pid, SIGHUP);
    while (waitpid(pid, &status, 0) < 0 && errno == EINTR) {}
    return WIFEXITED(status) ? WEXITSTATUS(status) : 128 + WTERMSIG(status);
}
