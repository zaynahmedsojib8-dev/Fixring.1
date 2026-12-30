// AIDL contract between the app process and the Shizuku "user service" that runs
// inside the shell (uid 2000) process created by the Shizuku server.
//
// This is the officially supported way to gain shell power with Shizuku: the app never
// executes anything with elevated rights itself, it asks the user service to run one
// command, and the user service only ever sees `sh -c <command>` for commands that were
// built by the closed SettingControl registry.
package com.fixring.ffsensipro.core.shell;

interface IRemoteShell {
    /**
     * Runs `sh -c command` with a hard timeout.
     * Returns a JSON string: {"code":int,"stdout":string,"stderr":string,"timedOut":bool,"error":string}
     */
    String exec(String command, int timeoutMs);

    /** Version of the running user service, used to detect a stale binder. */
    int serviceVersion();
}
