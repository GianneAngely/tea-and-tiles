// After packing: macOS gets an ad-hoc signature (an unsigned arm64 app will not start otherwise);
// Windows gets its icon and version info written into the .exe without Wine (resedit).
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

exports.default = async function afterPack(ctx) {
  const name = ctx.packager.appInfo.productFilename;
  if (ctx.electronPlatformName === 'darwin') {
    if (ctx.arch !== 4) return; // Arch.universal: sign only the merged app
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', path.join(ctx.appOutDir, `${name}.app`)], { stdio: 'inherit' });
  }
  if (ctx.electronPlatformName === 'win32') {
    const ResEdit = await import('resedit');
    const R = ResEdit.default ?? ResEdit;
    const exe = path.join(ctx.appOutDir, `${ctx.packager.config.executableName}.exe`);
    const nt = R.NtExecutable.from(fs.readFileSync(exe), { ignoreCert: true });
    const res = R.NtExecutableResource.from(nt);
    const ico = R.Data.IconFile.from(fs.readFileSync(path.join(__dirname, '..', 'app', 'icon.ico')));
    R.Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, 1033, ico.icons.map((i) => i.data));
    const vi = R.Resource.VersionInfo.fromEntries(res.entries)[0];
    const v = ctx.packager.appInfo.version.split('.').map(Number);
    vi.setStringValues({ lang: 1033, codepage: 1200 }, { ProductName: 'Tea & Tiles', FileDescription: 'Tea & Tiles', CompanyName: 'Gianne Angely', OriginalFilename: path.basename(exe), LegalCopyright: 'Gianne Angely' });
    vi.setFileVersion(v[0], v[1], v[2], 0, 1033);
    vi.setProductVersion(v[0], v[1], v[2], 0, 1033);
    vi.outputToResourceEntries(res.entries);
    res.outputResource(nt);
    fs.writeFileSync(exe, Buffer.from(nt.generate()));
  }
};
