# Setup

You need a **text editor** to write programs and a **compiler** to build them. Pick **one** of these ways. You can change later.

=== "In your browser (start here)"

    Nothing to install. Works on any computer, including a Chromebook.

    1. Make a free account at [github.com](https://github.com). Your username is public, and it does not have to be your real name.
    2. Open the [course repository](https://github.com/petro-tshakwanda/ece131l).
    3. Press the green **Code** button, choose **Codespaces**, then **Create codespace on main**.
    4. Wait a minute or two. An editor opens with the course files on the left and a terminal at the bottom.

    When you finish, go to [github.com/codespaces](https://github.com/codespaces) and stop your codespace. Free accounts have a monthly limit on hours.

=== "Windows"

    Use the Windows Subsystem for Linux (WSL). It gives you the same tools as the lab machines.

    1. Open **PowerShell** as administrator and run `wsl --install`. Restart when it asks.
    2. Open **Ubuntu** from the Start menu and choose a username and password. The password stays invisible while you type.
    3. In the Ubuntu window, run:

        ```bash
        sudo apt update
        sudo apt install -y build-essential gdb valgrind python3 git
        ```

    4. Install [VS Code](https://code.visualstudio.com) and its **WSL** extension.

=== "Mac"

    1. Open **Terminal** and run `xcode-select --install`. Accept the prompt.
    2. Install [VS Code](https://code.visualstudio.com).

    On a Mac, `gcc` is really a compiler called `clang`. It works for everything in this course. The checker cannot detect memory leaks on a Mac, so for labs 9 and later run it once in a codespace too.

=== "Linux"

    Install the tools with your package manager. On Ubuntu or Debian:

    ```bash
    sudo apt update
    sudo apt install -y build-essential gdb valgrind python3 git
    ```

## Get the course files

In a codespace you already have them. Otherwise run this once in your terminal:

```bash
git clone https://github.com/petro-tshakwanda/ece131l.git
cd ece131l
```

No luck with `git`? Press **Code**, then **Download ZIP** on the repository page.

## Get this week's files

The repository holds only the tools. Lessons, labs, and homework arrive when they open for you. First sign in on the [course materials](materials.md) page and choose your own password. Then, in the course folder:

```bash
python3 get.py            # shows what is open to you now
python3 get.py week-01    # gets the files for week 1
```

It asks for the username and password you use on this site. It never replaces a file you already have, so your work is safe.

If your codespace is older than a new version of these tools, run `git pull` first.

## Test your setup

```bash
gcc -Wall -Wextra -std=c11 code/week01/hello.c -o hello
./hello
```

You should see `Hello, world!`. You are ready.

## The commands you will use every day

| Command | What it does |
|---|---|
| `pwd` | shows which folder you are in |
| `ls` | lists the files here |
| `cd labs/lab01` | goes into a folder; `cd ..` goes back up |
| `cp a.c b.c` | copies a file |
| `mv a.c b.c` | renames or moves a file |
| `rm a.c` | deletes a file, with no undo |
| Up arrow | brings back the last command |
| Tab | completes a file name |
| Ctrl-C | stops a program that is stuck |

## When it does not work

| You see | Try |
|---|---|
| `gcc: command not found` | The compiler is not installed. Go through the steps for your system again. |
| `No such file or directory` | You are in another folder. Run `pwd` and `ls`. |
| `./hello: Permission denied` | Run `chmod +x hello`, or compile again. |
| Anything else | Copy the **whole** message and ask a TA. |
