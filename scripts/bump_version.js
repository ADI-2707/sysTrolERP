const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

function determineBumpType(commitMessage) {
  if (!commitMessage) return "patch";
  const msg = commitMessage.trim();
  if (
    /BREAKING[\s-]CHANGE/i.test(msg) ||
    /^[a-z]+(\([a-z0-9_-]+\))?!:/im.test(msg) ||
    /\n[a-z]+(\([a-z0-9_-]+\))?!:/im.test(msg)
  ) {
    return "major";
  }
  if (
    /^[a-z]*feat(\([a-z0-9_.-]+\))?:/im.test(msg) ||
    /\bfeat(\([a-z0-9_.-]+\))?:/i.test(msg)
  ) {
    return "minor";
  }
  return "patch";
}

function calculateNextVersion(currentVersion, bumpType) {
  const parts = (currentVersion || "0.1.0").split(".").map(Number);
  while (parts.length < 3) parts.push(0);

  if (bumpType === "major") {
    parts[0] += 1;
    parts[1] = 0;
    parts[2] = 0;
  } else if (bumpType === "minor") {
    parts[1] += 1;
    parts[2] = 0;
  } else {
    parts[2] = (parts[2] || 0) + 1;
  }
  return parts.join(".");
}

function syncVersionFiles(newVer, rootDir = process.cwd()) {
  const pkgPath = path.join(rootDir, "package.json");
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    pkg.version = newVer;
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
  }

  const webPath = path.join(rootDir, "frontend/apps/web/package.json");
  if (fs.existsSync(webPath)) {
    const webPkg = JSON.parse(fs.readFileSync(webPath, "utf8"));
    webPkg.version = newVer;
    fs.writeFileSync(webPath, JSON.stringify(webPkg, null, 2) + "\n");
  }

  const pyPath = path.join(rootDir, "backend/pyproject.toml");
  if (fs.existsSync(pyPath)) {
    let py = fs.readFileSync(pyPath, "utf8");
    py = py.replace(/version\s*=\s*"[^"]+"/, `version = "${newVer}"`);
    fs.writeFileSync(pyPath, py);
  }
}

function run() {
  let commitMessage = process.env.COMMIT_MESSAGE || "";
  if (!commitMessage) {
    try {
      commitMessage = execSync("git log -1 --pretty=%B", { encoding: "utf8" });
    } catch {
      commitMessage = "";
    }
  }

  const pkgPath = path.join(process.cwd(), "package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  const bumpType = determineBumpType(commitMessage);
  const newVer = calculateNextVersion(pkg.version, bumpType);

  syncVersionFiles(newVer);
  console.log(`Bumped version from ${pkg.version} to ${newVer} (${bumpType}) based on commit: "${commitMessage.split("\n")[0]}"`);
  return newVer;
}

if (require.main === module) {
  run();
}

module.exports = {
  determineBumpType,
  calculateNextVersion,
  syncVersionFiles,
  run,
};
