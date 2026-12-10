# WorkshopHub Training Setup Prompt

> Save this file to your Claude Code project or paste it as a slash command to automate your training environment setup.

---

## What this does

1. Helps you fork the WorkshopHub base repository and clone your fork.
2. Installs dependencies and verifies the local build.
3. Starts the application and confirms it is running.

You work **solo** on your own fork — there are no shared team-a/b/c/d repositories.
No self-hosted runner is required. Merge to `main` on your fork runs the shared CI **build** job on GitHub-hosted runners (GitHub Actions).

---

## Prerequisites (complete before running)

- [ ] You have a GitHub account and can access the base WorkshopHub repository (trainer will share the URL).
- [ ] [Optional] All required tools are installed (Node.js, pnpm, Docker, Docker Compose, make) — see **Step 0** below.

---

## Setup Instructions

Run the following steps in order. Each step has a verification check.

### Step 0: Install prerequisites

Run the installer script for your operating system. It detects what is already installed and only installs what is missing.

**macOS:**
```bash
bash setup/install-prerequisites-mac.sh
```

- Installs Homebrew if not present, then uses it to install Node.js 24 LTS, pnpm, Colima, Docker CLI, and Docker Compose.
- Starts Colima (Docker runtime) automatically.

**Windows (PowerShell):**
```powershell
.\setup\install-prerequisites-windows.ps1
```

- Uses `winget` to install Node.js 24 LTS, pnpm, Git for Windows, and Rancher Desktop (includes Docker and Docker Compose).
- After installation, launch Rancher Desktop from the Start menu and wait for it to finish initialising.
- Run all `make` commands in **Git Bash** (not PowerShell).

After the script completes, open a new terminal so all tools are on your PATH.

### Step 1: Fork the base repository and clone your fork

Confirm your SSH key is added to your GitHub account:

1. Check whether you already have a key: `ls ~/.ssh/id_ed25519.pub` (or `id_rsa.pub`)
2. If not, generate one: `ssh-keygen -t ed25519 -C "your@email.com"` — accept the default path, set a passphrase.
3. Copy the public key: `cat ~/.ssh/id_ed25519.pub` — copy the entire output.
4. Add it in GitHub: go to `https://github.com/settings/keys`, click **New SSH key**, paste the key, and save.
5. Test the connection: `ssh -T git@github.com` — you should see "Hi USERNAME! You've successfully authenticated, but GitHub does not provide shell access."

Then fork and clone:

1. Open the base WorkshopHub repository the trainer shared: `https://github.com/comatrix-1/workshophub-booking-main`.
2. Click **Fork** and create the fork under **your personal account** (not a shared organization).
3. Clone **your fork** (replace `YOUR_USERNAME` and the repository name if different):

```bash
git clone "git@github.com:YOUR_USERNAME/workshophub-booking-main.git"
cd workshophub-booking-main
```

Optional: keep the upstream base so you can pull trainer updates later:

```bash
git remote add upstream git@github.com:comatrix-1/workshophub-booking-main.git
git remote -v
```

Alternatively, with the GitHub CLI: `gh repo fork comatrix-1/workshophub-booking-main --clone`.

Verify: `ls` should show `api/`, `app/`, `Makefile`, `README.md`.

### Step 2: Install dependencies and set up the database

```bash
make setup
```

This installs all pnpm dependencies, generates the Prisma client, pushes the database schema, and seeds sample data.

Verify: no errors. You should see "Setup complete. Run 'make dev' to start."

### Step 3: Run the tests

```bash
make test
```

Verify: all tests pass (at minimum 7 tests).

### Step 4: Start the application

In one terminal:
```bash
make dev
```

Then open a second terminal and run the smoke test:
```bash
make smoke-test
```

Verify: all smoke tests pass (Health check, Training sessions, Single session, Missing session).

Open http://localhost:5173 in your browser and confirm the training sessions list loads.

Stop the dev server (`Ctrl+C`) after verifying.

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| `ssh -T git@github.com` fails | Check your SSH key is added at `github.com/settings/keys`; run `ssh-add ~/.ssh/id_ed25519` if the key is not loaded |
| Cannot fork / cannot see base repository | Confirm the repo is public, or ask the trainer to grant you Read access to the base repo |
| Cloned the base instead of your fork | Check `git remote -v` — `origin` should be under **your** username |
| `pnpm: command not found` | Run `npm install -g pnpm` |
| `make: command not found` | macOS: `xcode-select --install`; Windows: use Git Bash |
| `prisma db push` fails | Check `DATABASE_URL` in `.env` — copy from `.env.example` |
| Port 3001 already in use | Run `lsof -i :3001` and kill the process |
