# Running KAIRO on Windows

KAIRO runs every program inside a Linux sandbox. On Windows that Linux part comes from **WSL 2** (the Windows
Subsystem for Linux), and both ways described here need it:

- **Way A: Docker Desktop.** Install Docker Desktop, then two commands build and start KAIRO.
- **Way B: Ubuntu inside Windows, without Docker Desktop.** Ubuntu runs in WSL 2, the compilers are installed there
  (inside KAIRO's sandbox images), and KAIRO runs code with exactly the same limits as on the server.

Or use KAIRO online with nothing to install: <https://kairo-ai-phi.vercel.app>.

> Honest status: these steps follow Microsoft's and Docker's own instructions and the commands KAIRO's Linux
> setup is tested with. They have not been run on a Windows computer by the project's automated checks.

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
Keep Windows and WSL updated, and use the live site in the meantime.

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

## Common problems

| What you see | What to do |
|---|---|
| Virtual Machine Platform is not enabled | Step 1 above, then restart Windows. |
| Docker Desktop - WSL is unresponsive (`DockerDesktop/Wsl/CommandTimedOut`) | [If Docker Desktop then says "WSL is unresponsive"](#if-docker-desktop-then-says-wsl-is-unresponsive). |
| `WslRegisterDistribution failed with error: 0x80370102` | Virtualization is off in the BIOS/UEFI (step 1.1). |
| `Set RUNNER_TOKEN in .env` | You have no `.env` yet: `Copy-Item .env.example .env`. |
| The API keeps restarting (`docker compose ps`) | Update to this version: it fixes an API start-up crash inside the container. Then `docker compose up -d --build`. |
| A language says it is not installed | Build its image, e.g. `docker compose build sandbox-java`. |
| The build stops with `404 Not Found` or `Mirror sync in progress?` from ubuntu.com | Ubuntu's package servers were being updated. Wait a few minutes and run the same build command again; the steps that finished are kept. |
| Port 8080 is busy | Set `WEB_PORT=8090` in `.env` and open <http://localhost:8090>. |
| Docker Desktop and Way B both installed | Use one at a time; quit Docker Desktop before `docker compose` in Ubuntu. |
