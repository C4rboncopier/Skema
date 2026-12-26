"""Builds a stand-in of the Windows installer: Tauri's last script and Skema's window, under another
name, so it can be installed and removed without touching an installed Skema.
  python tools/check/installer-standin.py <empty work folder> [version] [dpi]
Needs one earlier `tauri build --bundles nsis`."""
import os
import re
import subprocess
import sys

work = os.path.abspath(sys.argv[1])
dpi = sys.argv[3] if len(sys.argv) > 3 else ""
version = sys.argv[2] if len(sys.argv) > 2 else "0.3.0"
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
tauri = os.path.join(root, "apps", "desktop", "src-tauri")
made = os.path.join(tauri, "target", "release", "nsis", "x64")
tools = os.path.join(os.environ["LOCALAPPDATA"], "tauri")
makensis = next(
    os.path.join(tools, d, "makensis.exe") for d in os.listdir(tools) if d.startswith("NSIS-3")
)
plugins = os.path.join(tools, "NSIS-plugins")
plugin = os.path.join(plugins, os.listdir(plugins)[0], "Plugins", "x86-unicode")
os.makedirs(work, exist_ok=True)


def write(name, text):
    with open(os.path.join(work, name), "w", encoding="utf-8-sig", newline="\n") as f:
        f.write(text)


def nsis(script, *flags):
    run = subprocess.run(
        [makensis, "-V2", *flags, os.path.join(work, script)], capture_output=True, text=True
    )
    print((run.stdout + run.stderr).strip())
    if run.returncode:
        sys.exit(run.returncode)


# An "app" that only leaves a note that it was opened
write(
    "app.nsi",
    'Unicode true\nSilentInstall silent\nRequestExecutionLevel user\nOutFile "skematest.exe"\n'
    'Section\nFileOpen $0 "$EXEDIR\\opened.txt" w\nFileClose $0\nSectionEnd\n',
)
nsis("app.nsi")

hooks = open(os.path.join(tauri, "windows", "hooks.nsh"), encoding="utf-8").read()
hooks = hooks.replace("$LOCALAPPDATA\\Skema", "$LOCALAPPDATA\\SkemaTest")
hooks = hooks.replace("${__FILEDIR__}", os.path.join(tauri, "windows"))
write("hooks.nsh", hooks)

text = open(os.path.join(made, "installer.nsi"), encoding="utf-8-sig").read()
text = text.replace('!include "' + os.path.join(tauri, "windows", "hooks.nsh"), '!include "' + os.path.join(work, "hooks.nsh"))
for name in os.listdir(made):
    if name.endswith(".nsh"):
        text = text.replace(f'!include "{name}"', f'!include "{os.path.join(made, name)}"')
text = text.replace('!include "pages\\', '!include "' + os.path.join(made, "pages") + "\\")
for key, value in {
    "PRODUCTNAME": "SkemaTest",
    "MAINBINARYNAME": "skematest",
    "MAINBINARYSRCPATH": os.path.join(work, "skematest.exe"),
    "BUNDLEID": "io.github.c4rboncopier.skematest",
    "VERSION": version,
    "VERSIONWITHBUILD": version + ".0",
    "OUTFILE": os.path.join(work, f"setup-{version}{'-' + dpi if dpi else ''}.exe"),
}.items():
    text, n = re.subn(rf'^!define {key} ".*"$', lambda _: f'!define {key} "{value}"', text, flags=re.M)
    assert n == 1, key
text = text.replace('!if "lzma" == "none"', '!if "none" == "none"')
# No file type, no skema: links, and none of the large files
text = re.sub(r"^.*(APP_ASSOCIATE|APP_UNASSOCIATE).*$", "", text, flags=re.M)
text = text.replace("Software\\Classes\\skema", "Software\\Classes\\skematest")
text = re.sub(r'^ *File .*arduino-(data\.zip|cli).*$', "  Sleep 900", text, flags=re.M)
text = text.replace('  File "${MAINBINARYSRCPATH}"', '  File "${MAINBINARYSRCPATH}"\n  Sleep 900')
left = [l for l in text.splitlines() if re.search(r"\bSkema\b(?!Test)", l) and "define" not in l]
print("lines that still say Skema:", left)
write("installer.nsi", text)
nsis("installer.nsi", f"-DADDITIONALPLUGINSPATH={plugin}", *([f"-DSK_TEST_DPI={dpi}"] if dpi else []))
