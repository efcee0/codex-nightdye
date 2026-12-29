# Nightdye for Codex CLI

Run Codex over animated terminal art. Nightdye starts with **Pinwheel Galaxy**. Pick a different background, adjust the UI colours or generate a landscape from a seed.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset=".github/Pinwheel.png">
  <img src=".github/Nightdye.gif" alt="A sample Codex chat over Pinwheel Galaxy. Nightdye’s theme picker previews Ember Pine and switches to Moonlake with the chat still in view.">
</picture>

Press **Ctrl-G** then **T** during a chat to preview themes. Use **↑ / ↓** to browse, **Enter** to apply or **Esc** to go back.

The demo starts with Pinwheel Galaxy in the `ultraviolet` theme. Try it offline with `nightdye preview --theme ultraviolet --sample`.

## Install and run

Use a truecolour terminal with Node.js 20 or newer. For live sessions, install [Codex CLI](https://learn.chatgpt.com/docs/codex/cli) and make sure `codex` is on your PATH. You can try the preview, Studio and Generator without Codex.

### Windows beta

Open PowerShell in Windows Terminal on Windows 10 (1809 or later) or Windows 11. Use x64 or Arm64 Node.js. Nightdye uses a prebuilt Windows terminal binding, so you can run it without WSL or a C compiler.

```powershell
npm.cmd install --global --include=optional "github:efcee0/codex-nightdye#feature/windows-support"
nightdye.cmd preview --sample
```

Press **Q** to leave the preview. Run `nightdye.cmd` to start a chat, or `nightdye.cmd -- resume --last` to resume one. Press **Ctrl-G** for controls. The same commands work in Command Prompt.

**To start Nightdye when you type `codex`**, run `nightdye.cmd enable`. Open a fresh PowerShell tab of the version shown, then run `codex`. This adds a marked block to your PowerShell 7 console profile, falling back to Windows PowerShell 5.1 when `pwsh.exe` is unavailable. Run `nightdye.cmd disable` before uninstalling to remove it.

- To skip Nightdye once, use `codex.cmd` for an npm installation or `codex.exe` for a standalone installation.
- If your profile cannot run scripts, use `nightdye.cmd` directly. Nightdye leaves your execution policy unchanged.
- If preview works but the terminal binding is missing, repeat the install with `--include=optional`. Live sessions need either `codex.exe` or the standard npm installation of `@openai/codex`.

### macOS and Linux

The first live session builds a small helper using the Xcode Command Line Tools on macOS or a C compiler and libc headers on Linux. For WSL, install Node.js and Codex inside your Linux distribution and follow these steps there.

With Git access to this repository, run the following command to **install or update Nightdye**. Using `--prefix` keeps the installation in your home folder, avoiding `EACCES` errors under `/usr/local` without `sudo`.

```sh
npm install --global --prefix "$HOME/.local" github:efcee0/codex-nightdye
```

If you get a `command not found` error when running `nightdye`, add this line to `~/.zshrc` (zsh) or `~/.bashrc` (Bash), then open a new terminal tab.

```sh
export PATH="$HOME/.local/bin:$PATH"
```

### Use Nightdye with `codex` (zsh)

To start Nightdye automatically when you type `codex`, run this **once** after installation.

```sh
nightdye enable
```

**Open a new terminal tab**, then run `codex` or `codex resume --last`. Press **Ctrl-G** to open Nightdye’s controls or **Ctrl-G** then **T** to [change themes](#switch-themes-during-a-chat). You can still run `nightdye` directly.

- **Skip Nightdye once** with `command codex`.
- **Turn it off** with `nightdye disable`, then open a new terminal tab.

`nightdye enable` adds a marked function to your zsh startup file (normally `~/.zshrc`). Scripts, pipes and commands such as `codex exec`, `codex --help` and `codex --version` continue to use the original Codex CLI.

### Run Nightdye directly

You can skip shell setup and start a themed session whenever you want. On Windows, use `nightdye.cmd` in place of `nightdye` in these examples.

```sh
nightdye                         # Start Codex in the current directory
nightdye --theme lagoon          # Try Moonlake with matching colours
nightdye --scene pine            # Change just the background for this launch
nightdye -- resume --last        # Pass interactive arguments to Codex
```

## Use the Ctrl-G menu

Press **Ctrl-G** during a chat. Use **↑ / ↓** to move, **Enter** to choose and **Esc** to go back or close. You can also press the key beside any action. The menu sits to the right on wider screens so you can see the changes in your chat.

| To change | What to do |
|---|---|
| Theme and chat colours | Choose **T** for [Themes](#switch-themes-during-a-chat). |
| Background only | Highlight a background to see it inside the menu. Press **Enter** to keep it, or use **1–4** to select a starter immediately. **L** opens all 17 backgrounds. |
| Custom landscape | Choose **X** to open the [Generator](#generate-a-background). |
| Brightness or speed | Highlight the setting and use **← / →**. **P** pauses or resumes motion. |
| Codex activity | Press **Tab** to switch between Idle, Thinking, Working and Waiting. **D** resets the selected activity. **Z** undoes the last reset. |

**While a background is highlighted**, try **− / +**, **[ / ]** or **P**. Each background keeps its own preview adjustments as you browse. **Enter** saves just the highlighted choice. **Esc** discards the preview. In the full gallery, Esc takes you back to the four starters.

In a live chat, changes made on the adjustment rows save immediately for the selected theme and activity. To undo a reset, press **Z** on that activity before changing its settings, resetting another activity or switching themes.

## Switch themes during a chat

1. Press **Ctrl-G**, then **T** or **Enter**. Move with **↑ / ↓** to compare themes. The **Live preview** inside the menu shows the highlighted background in motion behind a sample Codex chat and code diff. The sample stays separate from your conversation. **Active** marks your original theme.
2. Try **− / +** for brightness, **[ / ]** for speed or **P** for motion. You can move between themes and compare your adjustments before deciding.
3. Press **Enter** to apply the highlighted theme across all activities. Only the activity you were editing gets the new brightness, speed and motion settings. **Esc** discards the preview. **E** opens a copy in [Studio](#customise-the-colours) for colour editing.

Choose `default` to return to Nightdye’s original colours and your saved default settings. Activities without a saved background use Pinwheel Galaxy. In Preview, **Enter** tries a theme for that session only. In Generator or Studio, it loads the theme into your draft.

## Try the four backgrounds

Run `nightdye preview` after installation or `./nightdye preview` from a checkout. Preview and Studio work offline without Codex or a compiler.

| Key | Background | Scene name | Matching theme |
|---|---|---|---|
| **1** | Moonlake | `moonlake` | `lagoon` |
| **2** | Ember Pine | `pine` | `solstice` |
| **3** | **Pinwheel Galaxy** (default) | `pinwheel` | `default` or `ultraviolet` |
| **4** | Orion Nebula | `orion` | — |

Use **← / →** to browse, **C** to preview a chat and **Q** to quit. Press **L** to open all 17 backgrounds, then **L** again for the four starters. Press **T** to compare themes or **X** to generate your own. For shortcuts by mode, try `nightdye help preview`, `nightdye studio --help` or `nightdye generate --help`.

## Generate a background

Press **X** in Preview, or **Ctrl-G** then **X** during a Codex chat. You can also open the generator directly. From a source checkout, use `./nightdye` in place of `nightdye`.

```sh
nightdye generate
nightdye generate --seed "first light" --accent '#81eaff'
```

The **Generator** shows a fresh Moonlake landscape and its seed. The seed determines the mountains, trees, moon and reflections. Use the same seed and options to reproduce a design.

- **X** generates another landscape and palette with the same brightness, speed and pause settings. **V** keeps the colours and changes the terrain.
- **E** opens Studio to edit the colours of that exact draft.
- **Enter** saves a new `mix-…` theme and selects it. In a live chat it takes effect immediately across all activities.
- **Q** discards the draft and returns to your previous view in Preview or Codex.

To save a named theme directly without opening Studio, run `nightdye generate tide --seed "first light"`. Select it later with `nightdye use tide`.

## Customise the colours

To edit the current theme during a chat, press **Ctrl-G**, then **T**, then **E**. Studio opens a copy with your current background and colours. You can also start Studio directly with a name for the new theme.

```sh
nightdye studio midnight --theme lagoon
```

![Nightdye Studio showing a sample code edit over Moonlake](.github/Studio.png)

Use `nightdye studio --theme default` to start with Pinwheel Galaxy and the default colours.

- **Tab** or **U** selects a swatch. Press **#**, then type six hex digits or paste one colour such as `#65ebdc`. **Enter** applies the colour to the draft. **R** restores the selected swatch.
- **T** opens the theme picker. Use the arrows to compare designs. **Esc** keeps your draft, **Enter** loads the selection into it and **Z** restores your previous draft.
- **Enter** outside the colour field saves and selects the theme. **Q** discards the draft. Studio never overwrites an existing theme.

If the theme was saved but could not be selected, press **Enter** to retry activation or **Q** to keep the file for later. You can select it later with `nightdye use NAME`. If the name is taken, **N** gives the draft a new name.

<details>
<summary>More controls and backgrounds</summary>

Run `nightdye scenes` for the starters or `nightdye scenes --all` for every shortcut and scene name. Existing saved scenes still work. The former **1–4** shortcuts for Galaxy, Digital rain, Neon waves and Embers are now **Y**, **I**, **W** and **H**.

| Key | Action |
|---|---|
| **Ctrl-G** | Open controls. Press twice in a live session to send Ctrl-G to Codex. |
| **T** in controls | Browse themes with the arrow keys. **E** edits a copy. **Esc** cancels. |
| **X** in controls | Open Generator. **X** rerolls, **V** changes terrain and **E** opens Studio. |
| **L** | Switch between the four starters and the full gallery. |
| **+ / −**, **[ / ]**, **P** | Adjust brightness, change speed or pause motion. |
| **, / .**, **R** in Studio | Change the selected swatch’s hue or restore its original colour. Greys stay neutral. |
| **Tab**, **D**, **Z** in live controls | Choose an activity, reset it or undo its last reset. |
| **A** in Thinking or Working | Toggle faster animation for that activity. |
| **0** in controls outside Studio | Toggle plain text. |
| **Page Up / Down**, **Esc** | Review up to 10,000 lines in the normal buffer. **Esc** returns to live output. Typing or pasting also returns and sends your input to Codex. |

Backgrounds stay on your selection by default. The optional launch flags `--space` and `--cycle` still cycle through space scenes or the full gallery. Choosing a background stops cycling for that activity.

</details>

<details>
<summary>Generate, share and restore themes</summary>

```sh
nightdye generate tide --seed "north sea" --accent '#81eaff'
nightdye preview --theme tide --sample
nightdye use tide
nightdye export tide > tide.json
nightdye import tide.json coastal
nightdye themes
nightdye use default
```

The same seed and options reproduce a design. Omit the seed to randomise it. Use `--from lagoon` to copy a named theme. For Moonlake, `--colors '#53dfd0,#8683ff,#ffd3a2'` controls the sky, horizon and moon. All scenes support `--brightness` from 0 to 100, `--speed` from 0.2 to 2.5 and `--paused`.

Set UI colours with `--background`, `--foreground`, `--accent`, `--panel`, `--muted`, `--added` and `--removed`. Use quoted `#RRGGBB` values. Dark panels work best. Codex controls syntax highlighting separately through [tui.theme](https://learn.chatgpt.com/docs/config-file/config-reference).

Use 1–40 lowercase letters, digits or hyphens for a name, starting with a letter or digit. Import accepts version 1 JSON up to 64 KiB. Exports include the design, seed and palette. Activity preferences and chat content stay out of the file.

</details>

<details>
<summary>Automatic startup, storage and removal</summary>

The [optional zsh integration](#use-nightdye-with-codex-zsh) also works with `codex fork` and `codex agents`. Use `--no-alt-screen` to bypass it or set `NIGHTDYE_SCENE` to pin a scene. The older `AFTERGLOW_SCENE` setting still works if `NIGHTDYE_SCENE` is empty or unset.

If you enabled automatic startup, run `nightdye disable` and open a new terminal tab before moving or uninstalling Nightdye. To uninstall, use the same `--prefix` as the install command.

```sh
npm uninstall --global --prefix "$HOME/.local" codex-nightdye
```

On Windows, run `nightdye.cmd disable` if you enabled the PowerShell integration, then `npm.cmd uninstall --global codex-nightdye`.

Nightdye stores themes and per-activity preferences under `~/.config/nightdye` (`%USERPROFILE%\.config\nightdye` on Windows). On macOS and Linux it builds the helper under `~/.cache/nightdye`. Absolute `XDG_CONFIG_HOME` and `XDG_CACHE_HOME` values override these locations. Uninstalling leaves your designs and cache in place. A damaged settings file stays untouched until you repair or move it.

</details>

<details>
<summary>How it works and how to test</summary>

From a source archive or checkout, run `npm pack` and install the resulting tarball with `npm install --global --include=optional <tarball>`. For Windows development, run `npm.cmd install --include=optional` before testing.

Nightdye starts Codex in a pseudoterminal. A local Node process uses xterm.js to read the screen and draw art in unoccupied cells. Activity detection depends on Codex notifications, the window title and visible status text. Nightdye opens no network listener and writes no chat transcripts. Codex continues using its own network and storage settings.

```sh
npm test              # Renderer, gallery, Studio and themes
npm run test:package  # Offline global install
npm run test:pty      # Interactive fixtures and zsh integration
npm run test:windows  # Native Windows ConPTY integration
npm run test:codex    # Also start and exit the installed Codex CLI
npm run bundle        # Build the npm installer and source ZIP under dist/
```

The macOS and Linux interactive tests use Python 3, a C compiler and zsh. Windows tests exercise PowerShell and ConPTY with temporary settings and a local Codex fixture. Windows CI also starts the official Codex CLI from PowerShell, opens the theme picker and exits without signing in or sending a prompt. To include this check locally, set `NIGHTDYE_TEST_CODEX_BIN` to the directory containing the Codex launcher.

</details>

Nightdye is an independent project under the [MIT licence](LICENSE). Bundled libraries retain their [xterm.js](terminal/vendor/xterm-LICENSE.txt) and [Unicode 11 addon](terminal/vendor/addon-unicode11-LICENSE.txt) notices.
