"""Package the production Vite build as portable, offline browser apps."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "artifacts"
VERSION = json.loads((ROOT / "package.json").read_text())["version"]
TARGETS = [
    ("linux", "amd64", "Linux-x64", "ChemLab"),
    ("windows", "amd64", "Windows-x64", "ChemLab.exe"),
    ("darwin", "arm64", "macOS-Apple-Silicon", "ChemLab.command"),
    ("darwin", "amd64", "macOS-Intel", "ChemLab.command"),
    ("linux", "arm64", "Linux-arm64", "ChemLab"),
]


def build():
    OUT.mkdir(exist_ok=True)
    archives = []
    with tempfile.TemporaryDirectory() as directory:
        work = Path(directory)
        shutil.copytree(ROOT / "dist", work / "dist")
        shutil.copy(ROOT / "release/launcher.go", work)
        dependencies = json.loads((ROOT / "package-lock.json").read_text())["packages"]
        with (work / "dist/NOTICES.txt").open("w", encoding="utf-8") as notices:
            for key, pkg in dependencies.items():
                if not key or pkg.get("dev") or pkg.get("optional"):
                    continue
                print(key, pkg["version"], pkg.get("license", ""), file=notices)
                license_file = ROOT / key / "LICENSE"
                if key == "node_modules/@rdkit/rdkit":
                    print("See RDKit-license.txt", file=notices)
                elif key == "node_modules/@react-three/fiber":
                    print("Paul Henschel and react-three-fiber contributors", file=notices)
                    print("MIT license text as reproduced below for React.", file=notices)
                else:
                    print(license_file.read_text(), file=notices)
                print(file=notices)
        for system, arch, label, name in TARGETS:
            print("Building", label, flush=True)
            subprocess.run(
                ["go", "build", "-trimpath", "-buildvcs=false", "-ldflags=-s -w",
                 "-o", name, "launcher.go"],
                cwd=work, check=True,
                env=dict(os.environ, CGO_ENABLED="0", GOOS=system, GOARCH=arch),
            )
            path = OUT / f"ChemLab-AI-{VERSION}-{label}.zip"
            executable = work / name
            executable.chmod(0o755)
            with ZipFile(path, "w", ZIP_DEFLATED) as archive:
                archive.write(executable, name)
                archive.write(ROOT / "release/INSTALL.txt", "INSTALL.txt")
                archive.write(work / "dist/NOTICES.txt", "NOTICES.txt")
                archive.write(work / "dist/RDKit-license.txt", "RDKit-license.txt")
                goroot = subprocess.check_output(["go", "env", "GOROOT"], text=True).strip()
                archive.write(Path(goroot) / "LICENSE", "Go-LICENSE.txt")
            archives.append(path)

        path = OUT / f"ChemLab-AI-{VERSION}-Web.zip"
        with ZipFile(path, "w", ZIP_DEFLATED) as archive:
            for file in sorted((work / "dist").rglob("*")):
                if file.is_file():
                    archive.write(file, file.relative_to(work / "dist"))
            archive.write(ROOT / "release/INSTALL.txt", "INSTALL.txt")
        archives.append(path)
    with (OUT / "SHA256SUMS.txt").open("w", encoding="ascii", newline="\n") as sums:
        for path in archives:
            with ZipFile(path) as archive:
                if archive.testzip() is not None:
                    raise RuntimeError(f"Corrupt archive {path}")
            sums.write(f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.name}\n")


if __name__ == "__main__":
    build()
