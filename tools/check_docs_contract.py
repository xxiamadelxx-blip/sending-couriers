"""Validate active documentation routes without re-reading all historical reports.

Run from any directory; no network or optional dependencies.
Obsidian settings and exact-case local Git paths are validated; external links,
anchors and historical reports are not crawled. Git is the baseline; optional
--manifest accepts the same [path,type,sha,size] inventory in audit snapshots.
"""
import argparse,json,re,subprocess
from pathlib import Path,PurePosixPath
from urllib.parse import unquote
import posixpath

root=Path(__file__).resolve().parents[1]
active = ['AGENTS.md', 'README.md', 'docs/README.md', 'docs/agent-rules.md', 'docs/api.md', 'docs/deploy.md', 'docs/testing.md', 'docs/security.md', 'docs/known-issues.md', 'docs/decisions/README.md', 'docs/decisions/0001-documentation-contract.md', 'docs/research/README.md', 'docs/archive/README.md', 'docs/context.md', 'docs/milestones.md', 'docs/PROJECT_CONTEXT.md', 'docs/ARCHITECTURE.md']
parser=argparse.ArgumentParser()
parser.add_argument("--manifest",type=Path,help="Exact source tree inventory for text-only audit checkout")
args=parser.parse_args()
if args.manifest:
    known={x[0] for x in json.loads(args.manifest.read_text())}
    known.update(p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file() and ".git" not in p.parts)
else:
    known=set(subprocess.check_output(["git","-C",str(root),"ls-files","-z"],text=True).split("\0"))
    known.update(active)
    known.update(p.relative_to(root).as_posix() for p in (root/"docs").rglob("*") if p.is_file())
errors=[]
for path in active:
    f=root/path
    if not f.is_file():errors.append(f"{path}: missing document");continue
    for line_no,line in enumerate(f.read_text(encoding="utf-8").splitlines(),1):
        for m in re.finditer(r'\]\(\s*(<[^>]+>|[^\s)]+)(?:\s+"[^"]*")?\s*\)',line):
            target=m.group(1).strip("<>")
            if target.startswith(("#","//")) or re.match(r"[a-zA-Z][a-zA-Z0-9+.-]*:",target):continue
            local=unquote(target.split("#",1)[0])
            dest=posixpath.normpath(posixpath.join(posixpath.dirname(path),local))
            if dest not in known and not any(p.startswith(dest.rstrip("/")+"/") for p in known):
                errors.append(f"{path}:{line_no}: {target}")
conf=root/"docs/.obsidian/app.json"
try:
    settings=json.loads(conf.read_text())
    if settings.get("useMarkdownLinks") is not True or settings.get("newLinkFormat")!="relative":
        errors.append("Obsidian: use Markdown and relative links")
except (OSError,ValueError) as e:errors.append(str(e))
if (root/"AGENTS.md").stat().st_size>8192:errors.append("AGENTS exceeds 8 KiB startup target; move detail to domain rules.")
if errors:
    print("\n".join(errors));raise SystemExit(1)
print(f"PASS: {len(active)} active documents; relative destinations, Obsidian configuration, AGENTS startup budget")
