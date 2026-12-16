# Running KAIRO on Windows

KAIRO runs every program inside a Linux sandbox. On Windows that Linux part comes from **WSL 2** (the Windows
Subsystem for Linux), and both ways described here need it:

- **Way A: Docker Desktop.** Install Docker Desktop, then two commands build and start KAIRO.
- **Way B: Ubuntu inside Windows, without Docker Desktop.** Ubuntu runs in WSL 2, the compilers are installed there
  (inside KAIRO's sandbox images), and KAIRO runs code with exactly the same limits as on the server.

Or use KAIRO online with nothing to install: <https://kairo-ai-phi.vercel.app>. If WSL itself is broken on your PC,
see [When Docker cannot run on this PC](#4-when-docker-cannot-run-on-this-pc): KAIRO also runs in a GitHub Codespace,
a Linux machine in the cloud that you open in the browser.

> Honest status: these steps follow Microsoft's and Docker's own instructions and the commands KAIRO's Linux
> setup is tested with. On the project's own Windows 11 PC, Docker Desktop could not start because of a WSL bug in
> that Windows build ([below](#when-wsl-itself-is-broken-corrupted-class-not-registered-access-is-denied)), so
> Way A and Way B have not run on Windows yet.

## 1. Fix "Virtual Machine Platform is not enabled"

If Docker Desktop shows **"Virtual Machine Platform is not enabled"** and **Engine stopped**, Windows is missing a
feature that WSL 2 needs. Docker cannot start until it is on. It takes about two minutes and one restart.

1. **Check that virtualization is on.** Press `Ctrl+Shift+Esc` to open Task Manager, go to **Performance → CPU**
   and look at **Virtualization**.
   - **Enabled**: go to step 2.
   - **Disabled**: it has to be switched on in the computer's BIOS/UEFI setup (restart, then press the key your
     laptop shows at start-up, often F2, F10, Del or Esc). The setting is called *Intel Virtualization
     Technology (VT-x)* or *SVM Mode* on AMD. The menu differs between makers; on a college or office computer, ask
     the administrator.
2. **Turn on the two Windows features.** Click Start, type `PowerShell`, right-click **Windows PowerShell** and
   choose **Run as administrator**. Paste these two lines (the commands from Microsoft's WSL guide):

   ```powershell
   dism.exe /online /enable-feature /featurename:Microsoft-Windows-Subsystem-Linux /all /norestart
   dism.exe /online /enable-feature /featurename:VirtualMachinePlatform /all /norestart
   ```

   The command in Docker's message, `Enable-WindowsOptionalFeature -Online -FeatureName VirtualMachinePlatform`,
   does the same as the second line.
3. **Restart Windows** (Start → Power → Restart). Restarting only Docker Desktop is not enough.
4. **Update WSL.** Open PowerShell (normal, not administrator) and run:

   ```powershell
   wsl --update
   wsl --set-default-version 2
   wsl --status
   ```

5. **Start Docker Desktop** again and wait until the bottom-left corner says **Engine running**.

### If Docker Desktop then says "WSL is unresponsive"

That message (error `DockerDesktop/Wsl/CommandTimedOut`) means Windows' WSL service stopped answering: Docker asked
it for its list of Linux systems (`wsl -l -v`) and got no reply. Docker cannot start until WSL answers again, and
Way B below needs the same WSL. Go through these steps in order and stop as soon as `wsl -l -v` replies within a
few seconds:

1. **Restart Windows** with Start → Power → **Restart**. (*Shut down* is not the same: Windows' fast start-up keeps
   part of the old session, including a stuck WSL.)
2. Open PowerShell with **Run as administrator** and run:

   ```powershell
   wsl --shutdown
   wsl --update
   wsl -l -v
   ```

   If a command shows nothing for a minute, press `Ctrl+C` and go on to step 3.
3. **Stop the stuck WSL service**, still as administrator, then restart Windows:

   ```powershell
   taskkill /f /im wslservice.exe
   wsl --update
   ```

   (A workaround from WSL's issue tracker; `Stop-Service WslService` then `Start-Service WslService` does the same
   more gently. It does not help with every hang.)
4. **Make sure the hypervisor starts with Windows** (from Docker's troubleshooting guide): as administrator run
   `bcdedit /set hypervisorlaunchtype auto`, then restart Windows.
5. When `wsl -l -v` answers, start Docker Desktop and wait for **Engine running**.

If WSL still never answers, the problem is in Windows' WSL itself, not in KAIRO: recent Windows and WSL versions have
open reports of this hang ([docker/desktop-feedback#936](https://github.com/docker/desktop-feedback/issues/936)).
Keep Windows and WSL updated, and use one of the [alternatives](#4-when-docker-cannot-run-on-this-pc) in the meantime.

### When WSL itself is broken ("corrupted", "Class not registered", "Access is denied")

This is what happened on the project's own Windows 11 PC (build 26300.10253, WSL 3.0.5, Docker Desktop 4.102),
in this order:

1. `wsl --shutdown` answered *"WSL installation appears to be corrupted (Error code:
   Wsl/CallMsi/Install/REGDB_E_CLASSNOTREG). Press any key to repair WSL"*. Pressing a key reinstalled WSL 3.0.5, and
   `wsl --version` then printed its versions in the administrator PowerShell. **Do this first**: it is the repair
   WSL offers itself.
2. Docker Desktop still could not start: first *"Access is denied. Wsl/CallMsi/E_ACCESSDENIED"* (WSL tried to
   install itself again when Docker, running as a normal user, asked for its version), then *"WSL is
   unresponsive"* (`DockerDesktop/Wsl/CommandTimedOut`).

The second part matches an open WSL bug on recent Windows 11 builds (25H2 26200 and 26H2 26300) with WSL 3.0.5:
Windows refuses to install WSL's background service ("Access is denied"), so WSL works only partly
([microsoft/WSL#42347](https://github.com/microsoft/WSL/issues/42347)). On that issue a WSL contributor asked the
people affected whether they run third-party antivirus software and suggested undoing the November 2026 Windows
update; at the time of writing there is no fix. If you hit it:

* Remove third-party antivirus software (Settings → Apps), restart, and run `wsl --update` as administrator. Windows'
  own Microsoft Defender switches back on by itself.
* Or undo the latest Windows update: Settings → Windows Update → Update history → Uninstall updates.
* Otherwise use KAIRO without Docker on this PC: see [When Docker cannot run on this PC](#4-when-docker-cannot-run-on-this-pc).

A script checks all of this and tells you the next step (it changes nothing unless you add `-Fix`):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\check.ps1
```

WSL 2 needs Windows 11, or Windows 10 version 1903 (build 18362.1049) or later.

## 2. Way A: Docker Desktop

In PowerShell, inside the KAIRO folder (for example `cd $HOME\Documents\KAIRO`):

```powershell
Copy-Item .env.example .env
notepad .env        # change RUNNER_TOKEN=change-me to any long random text, then save
docker compose --profile images build
docker compose up -d
```

Open <http://localhost:8080>. The first build downloads Ubuntu and every compiler, about 8 to 11 GB, so it can take
a while. To start faster with only C, C++ and Python, build just those images instead of `--profile images`:

```powershell
docker compose build sandbox-gcc sandbox-python runner api
docker compose up -d
```

The other languages then show as not installed until their images are built. `docker compose down` stops KAIRO.

## 3. Way B: Ubuntu inside Windows (no Docker Desktop)

This installs Ubuntu in WSL 2 and, inside it, the Docker engine, then builds KAIRO's sandbox images there: the
compilers live on your computer, and every program still runs with no network, a read-only system, a non-root user
and memory, CPU, process and time limits. It needs step 1 above (virtualization and Virtual Machine Platform).

1. In PowerShell: `wsl --install -d Ubuntu-24.04`, then choose a Linux user name and password when Ubuntu opens.
   (If Docker Desktop is also installed, quit it first so the two engines do not compete.)
2. In the Ubuntu window, copy KAIRO into Linux (building from the Windows drive works but is much slower) and run the
   setup script:

   ```bash
   cp -r /mnt/c/Users/YOUR-NAME/Documents/KAIRO ~/KAIRO   # YOUR-NAME = your Windows user folder, e.g. vedan
   cd ~/KAIRO
   bash scripts/wsl/setup.sh
   ```

   The script installs the Docker engine from Ubuntu's own packages, switches on systemd for WSL if needed, and
   checks that the engine runs. It asks for your Ubuntu password (sudo) and changes nothing outside Ubuntu.
3. Close Ubuntu, run `wsl --shutdown` in PowerShell, open Ubuntu again, then:

   ```bash
   cd ~/KAIRO
   bash scripts/wsl/setup.sh --start      # builds the images (C, C++, Python first) and starts KAIRO
   ```

4. Open <http://localhost:8080> in your Windows browser. `bash scripts/wsl/setup.sh --all` builds every language.

Running programs straight on Windows or straight in Ubuntu, without these sandboxes, is not offered: KAIRO's 34
languages expect the sandbox layout (`/workspace`, helper files), and running untrusted code without limits would
remove the protection the project is built on.

## 4. When Docker cannot run on this PC

If WSL is broken on your computer (see above), none of these needs it:

1. **KAIRO online**: <https://kairo-ai-phi.vercel.app>. Nothing to install; all its languages, Saarthi and
   accounts. Programs run in a Vercel Sandbox with the same limits.
2. **GitHub Codespaces**: the full KAIRO stack, with the same containers a lab server runs, on a Linux machine in
   the cloud that you open in the browser. Personal GitHub accounts get free hours every month.
   Tested on 17 Dec 2026: from a new codespace these steps built and started KAIRO in about three minutes,
   and C, C++ and Python programs ran in it, including a compile error, input and the time limit.

   1. On the repository page: **Code → Codespaces → Create codespace** (4-core). Wait until the setup has finished.
   2. In the terminal at the bottom:

      ```bash
      cp .env.example .env && sed -i "s/^RUNNER_TOKEN=change-me$/RUNNER_TOKEN=$(openssl rand -hex 32)/" .env
      docker compose build sandbox-gcc sandbox-python runner api
      docker compose up -d
      ```

   3. Open port **8080** from the **Ports** tab. Stop the codespace when you finish (it also stops itself after 30
      idle minutes). Details, costs and the other languages: [codespaces.md](codespaces.md).
3. **Ubuntu in a virtual machine** (VirtualBox or VMware Workstation): install Ubuntu 24.04 in the virtual machine,
   copy the KAIRO folder into it, run `bash scripts/wsl/setup.sh` and then `bash scripts/wsl/setup.sh --start` (the
   script works on a normal Ubuntu too), forward port 8080 to the virtual machine (VirtualBox: Settings → Network →
   Port Forwarding, host port 8080 to guest port 8080) and open <http://localhost:8080> in Windows. With Windows'
   Virtual Machine Platform switched on, VirtualBox runs on Windows' own hypervisor, which is slower. Not tried on
   Windows yet; the script is tested on Ubuntu 24.04.
4. **Windows Pro, Enterprise or Education only**: Docker Desktop can use Hyper-V instead of WSL. Turn on **Hyper-V**
   in *Turn Windows features on or off*, restart, then in Docker Desktop untick **Settings → General → Use the WSL 2
   based engine**. Windows Home has no Hyper-V. Not tried on Windows yet.

## Common problems

| What you see | What to do |
|---|---|
| Virtual Machine Platform is not enabled | Step 1 above, then restart Windows. |
| Docker Desktop - WSL is unresponsive (`DockerDesktop/Wsl/CommandTimedOut`) | [If Docker Desktop then says "WSL is unresponsive"](#if-docker-desktop-then-says-wsl-is-unresponsive). |
| `WSL installation appears to be corrupted` (`Wsl/CallMsi/Install/REGDB_E_CLASSNOTREG`) | Press a key to let WSL repair itself, in an administrator PowerShell ([details](#when-wsl-itself-is-broken-corrupted-class-not-registered-access-is-denied)). |
| `Wsl/CallMsi/E_ACCESSDENIED` in Docker Desktop | WSL works only as administrator: a WSL bug on recent Windows 11 builds ([details](#when-wsl-itself-is-broken-corrupted-class-not-registered-access-is-denied)); meanwhile [run KAIRO without Docker on this PC](#4-when-docker-cannot-run-on-this-pc). |
| `WslRegisterDistribution failed with error: 0x80370102` | Virtualization is off in the BIOS/UEFI (step 1.1). |
| `Set RUNNER_TOKEN in .env` | You have no `.env` yet: `Copy-Item .env.example .env`. |
| The API keeps restarting (`docker compose ps`) | Update to this version: it fixes an API start-up crash inside the container. Then `docker compose up -d --build`. |
| A language says it is not installed | Build its image, e.g. `docker compose build sandbox-java`. |
| The build stops with `404 Not Found` or `Mirror sync in progress?` from ubuntu.com | Ubuntu's package servers were being updated. Wait a few minutes and run the same build command again; the steps that finished are kept. |
| Port 8080 is busy | Set `WEB_PORT=8090` in `.env` and open <http://localhost:8090>. |
| Docker Desktop and Way B both installed | Use one at a time; quit Docker Desktop before `docker compose` in Ubuntu. |
