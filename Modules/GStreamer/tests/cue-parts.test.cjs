// Parts of an indexed file (Mp4BoxReader): node Modules/GStreamer/tests/cue-parts.test.cjs
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync } = require('node:child_process');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-parts-'));
try {
  fs.copyFileSync(path.join(__dirname, 'cue-parts.fixture'), path.join(dir, 'Program.cs'));
  fs.writeFileSync(path.join(dir, 'cue-parts.csproj'), `<Project Sdk="Microsoft.NET.Sdk.Web"><PropertyGroup><TargetFramework>net10.0</TargetFramework><OutputType>Exe</OutputType><Nullable>annotations</Nullable><ImplicitUsings>enable</ImplicitUsings></PropertyGroup><ItemGroup><ProjectReference Include="${path.resolve(__dirname, '../GStreamer.csproj')}" /></ItemGroup></Project>`);
  const run = spawnSync('dotnet', ['run', '--project', dir, '-c', 'Release', '-v', 'q'], { encoding: 'utf8' });
  process.stdout.write(run.stdout || '');
  process.stderr.write(run.stderr || '');
  process.exitCode = run.status ?? 1;
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
