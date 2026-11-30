const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const {
  determineBumpType,
  calculateNextVersion,
  syncVersionFiles,
} = require("./bump_version");

test("determineBumpType identifies major bumps from breaking changes", () => {
  assert.equal(determineBumpType("feat!: redesign timesheet schema"), "major");
  assert.equal(determineBumpType("fix(core)!: drop legacy python 3.10"), "major");
  assert.equal(
    determineBumpType("fix: update models\n\nBREAKING CHANGE: remove row_id"),
    "major"
  );
  assert.equal(
    determineBumpType("refactor: split api\n\nBREAKING-CHANGE: v1 endpoints dropped"),
    "major"
  );
});

test("determineBumpType identifies minor bumps from new features", () => {
  assert.equal(determineBumpType("feat: add duration calculator"), "minor");
  assert.equal(
    determineBumpType("feat(timesheets): support start and end time"),
    "minor"
  );
  assert.equal(
    determineBumpType(
      "Merge pull request #3 from feat/optional-duration\n\nfeat(timesheets): add start time"
    ),
    "minor"
  );
});

test("determineBumpType identifies patch bumps for fixes, chores, and refactors", () => {
  assert.equal(determineBumpType("fix: resolve visibility bug"), "patch");
  assert.equal(determineBumpType("fix(grid): adjust padding"), "patch");
  assert.equal(determineBumpType("chore: update dependencies"), "patch");
  assert.equal(determineBumpType("refactor: clean up selectors"), "patch");
  assert.equal(determineBumpType("docs: update api reference"), "patch");
  assert.equal(determineBumpType(""), "patch");
  assert.equal(determineBumpType(null), "patch");
});

test("calculateNextVersion calculates correct SemVer increment", () => {
  assert.equal(calculateNextVersion("0.1.6", "patch"), "0.1.7");
  assert.equal(calculateNextVersion("0.1.6", "minor"), "0.2.0");
  assert.equal(calculateNextVersion("0.1.6", "major"), "1.0.0");
  assert.equal(calculateNextVersion("1.4.9", "patch"), "1.4.10");
  assert.equal(calculateNextVersion("1.4.9", "minor"), "1.5.0");
  assert.equal(calculateNextVersion("1.4.9", "major"), "2.0.0");
});

test("syncVersionFiles updates package.json, web package.json, and pyproject.toml", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "systrol-ver-"));
  try {
    const pkgPath = path.join(tmpDir, "package.json");
    fs.writeFileSync(pkgPath, JSON.stringify({ name: "root", version: "0.1.6" }, null, 2));

    const webDir = path.join(tmpDir, "frontend/apps/web");
    fs.mkdirSync(webDir, { recursive: true });
    const webPkgPath = path.join(webDir, "package.json");
    fs.writeFileSync(webPkgPath, JSON.stringify({ name: "web", version: "0.1.6" }, null, 2));

    const pyDir = path.join(tmpDir, "backend");
    fs.mkdirSync(pyDir, { recursive: true });
    const pyPath = path.join(pyDir, "pyproject.toml");
    fs.writeFileSync(pyPath, '[project]\nname = "systrol-backend"\nversion = "0.1.6"\n');

    syncVersionFiles("0.2.0", tmpDir);

    const updatedPkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    const updatedWebPkg = JSON.parse(fs.readFileSync(webPkgPath, "utf8"));
    const updatedPy = fs.readFileSync(pyPath, "utf8");

    assert.equal(updatedPkg.version, "0.2.0");
    assert.equal(updatedWebPkg.version, "0.2.0");
    assert.match(updatedPy, /version = "0\.2\.0"/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
