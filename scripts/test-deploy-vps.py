"""Exercise deployment orchestration with local Git repositories and mocked services."""
import json
import os
from pathlib import Path
import subprocess
import shutil
import tempfile
import unittest

DEPLOY = Path(__file__).with_name('deploy-vps.sh').resolve()


class DeploymentTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='navorika-deploy-test-')
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.env = dict(os.environ, GIT_AUTHOR_NAME='Deploy Test',
                        GIT_AUTHOR_EMAIL='test@example.invalid',
                        GIT_COMMITTER_NAME='Deploy Test',
                        GIT_COMMITTER_EMAIL='test@example.invalid')
        self.source = self.root / 'source'
        self.source.mkdir()
        self.git(self.source, 'init', '-b', 'main')
        (self.source / '.gitignore').write_text('.next/\nnode_modules/\n.env*\n')
        (self.source / 'release-source.txt').write_text('old-source')
        self.git(self.source, 'add', '.')
        self.git(self.source, 'commit', '-m', 'Old release')
        self.old = self.git(self.source, 'rev-parse', 'HEAD')
        (self.source / 'release-source.txt').write_text('new-source')
        self.git(self.source, 'commit', '-am', 'New release')
        self.target = self.git(self.source, 'rev-parse', 'HEAD')
        self.app = self.root / 'app'
        self.git(self.root, 'clone', str(self.source), str(self.app))
        self.git(self.app, 'reset', '--hard', self.old)
        for name, value in [('.next', 'old-build'), ('node_modules', 'old-deps')]:
            (self.app / name).mkdir()
            (self.app / name / 'marker').write_text(value)
        (self.app / '.env.local').write_text('FIXTURE_ENV=available\n')
        self.bin = self.root / 'bin'
        self.bin.mkdir()
        self.log = self.root / 'services.log'
        self.pm2_policy_log = self.root / 'pm2-policies.log'
        self.pm2_state = self.root / 'pm2-current-policy.txt'
        self.pm2_state.write_text('')

        self.old_step = self.root / 'previous-step-engine'
        self.new_step = self.root / 'new-step-engine'
        for binary in [self.old_step, self.new_step]:
            binary.write_text('#!/bin/sh\nexit 0\n')
            binary.chmod(0o755)
        self.step_state = self.root / 'pm2-step-path.txt'
        self.step_state.write_text(str(self.old_step))
        self.step_log = self.root / 'pm2-step-paths.log'
        self.preflight_log = self.root / 'preflight-paths.log'
        self.real_node = shutil.which('node')
        self.stub('node', f"""
if [[ "${{1:-}}" = --import && "${{2:-}}" = tsx ]]; then
  case "${{3:-}}" in
    scripts/sitemap-state.mjs)
      printf '{{}}' > "$5"
      printf '{{}}' ;;
    scripts/flagship-preflight.ts)
      printf '%s\\n' "$STEP_TO_OBJ_PATH" >> "{self.preflight_log}"
      [[ "$TEST_FAILURE" != step_preflight ]] ;;
    scripts/step-deploy-smoke.ts)
      [[ "$TEST_FAILURE" != step_http ]] ;;
    --test) true ;;
    *) exit 90 ;;
  esac
else
  exec "{self.real_node}" "$@"
fi
""")
        self.stub('pm2', f"""
if [ "${{1:-}}" = jlist ]; then
  python3 -c 'import json, pathlib, sys; p = pathlib.Path(sys.argv[1]).read_text(); s = pathlib.Path(sys.argv[2]); env = dict(args=["start", "-p", "3100"]); env["NAVORIKA_SEO_POLICY"] = p; env.update(STEP_TO_OBJ_PATH=s.read_text()) if s.exists() else None; print(json.dumps([dict(name="navorika", pm2_env=env)]))' "{self.pm2_state}" "{self.step_state}"
else
  printf "%s\\n" "$*" >> "$TEST_SERVICE_LOG"
  if [ "${{1:-}}" = restart ]; then
    printf "%s\\n" "${{NAVORIKA_SEO_POLICY:-unset}}" >> "{self.pm2_policy_log}"
    printf "%s" "${{NAVORIKA_SEO_POLICY:-}}" > "{self.pm2_state}"
    printf "%s\\n" "${{STEP_TO_OBJ_PATH-}}" >> "{self.step_log}"
    printf "%s" "${{STEP_TO_OBJ_PATH-}}" > "{self.step_state}"
  fi
fi
""")
        self.stub('nginx', '''
printf '%s\\n' 'server_name navorika.com www.navorika.com;' '    proxy_pass http://127.0.0.1:3100;'
''')
        self.stub('curl', '''
OUT=""
HDR=""
URL=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    -o) OUT="$2"; shift 2 ;;
    -D) HDR="$2"; shift 2 ;;
    -w) shift 2 ;;
    --retry|--retry-delay|--max-time) shift 2 ;;
    -*) shift ;;
    *) URL="$1"; shift ;;
  esac
done

if [ "$TEST_FAILURE" = health ] && grep -q '^restart navorika --update-env$' "$TEST_SERVICE_LOG"; then
  exit 22
fi

BODY=""
HEADER_TEXT=$'HTTP/1.1 200 OK\\r\\nContent-Type: text/html; charset=utf-8\\r\\n'
POLICY="${NAVORIKA_SEO_POLICY:-consolidated}"

case "$URL" in
  */sitemap.xml)
    COUNT=149
    if [ "$POLICY" = legacy ]; then COUNT=2754; fi
    if [ "$TEST_FAILURE" = seo_sitemap ]; then COUNT=2754; fi
    DATE=2026-08-15
    if [ "$TEST_FAILURE" = seo_date ]; then DATE=2099-02-31; fi
    BODY=$(awk -v n="$COUNT" -v date="$DATE" 'BEGIN { for (i=1; i<=n; i++) printf "<url><loc>https://navorika.com/u/%d</loc><lastmod>%s</lastmod></url>", i, date }')
    ;;
  */robots.txt)
    if [ "$TEST_FAILURE" = seo_robots_txt ]; then
      BODY=$'User-agent: *\\nDisallow: /tools/\\nSitemap: https://navorika.com/sitemap.xml\\n'
    else
      BODY=$'User-agent: *\\nAllow: /\\nDisallow: /api/\\nSitemap: https://navorika.com/sitemap.xml\\n'
    fi
    ;;
  */tools/bmr-calculator)
    META="noindex, follow"
    if [ "$POLICY" = legacy ]; then META="index, follow"; fi
    if [ "$TEST_FAILURE" = seo_bmr_index ]; then META="index, follow"; fi
    BODY="<html><head><meta name=\\"robots\\" content=\\"$META\\"/></head></html>"
    ;;
  *)
    META="index, follow"
    if [ "$TEST_FAILURE" = seo_home_noindex ] && [ "${URL##*:3100}" = "/" ]; then
      META="noindex, follow"
    fi
    if [ "$TEST_FAILURE" = seo_xrobots ]; then
      HEADER_TEXT="${HEADER_TEXT}"$'X-Robots-Tag: noindex\\r\\n'
    fi
    BODY="<html><head><meta name=\\"robots\\" content=\\"$META\\"/></head></html>"
    ;;
esac

if [ -n "$HDR" ]; then printf '%s' "$HEADER_TEXT" > "$HDR"; fi
if [ -n "$OUT" ] && [ "$OUT" != /dev/null ]; then
  printf '%s' "$BODY" > "$OUT"
elif [ "$OUT" != /dev/null ]; then
  printf '%s' "$BODY"
fi
if [ "$OUT" = /dev/null ]; then printf "HTTP 200\\n"; fi
''')
        self.stub('npm', '''
if [ "$1" = ci ]; then
  mkdir -p node_modules
  printf new-deps > node_modules/marker
elif [ "$1 $2" = "run build" ]; then
  test -f .env.local || exit 9
  if [ "$TEST_FAILURE" = build ]; then exit 7; fi
  mkdir -p .next
  printf new-build > .next/marker
fi
''')
        self.env.pop('STEP_TO_OBJ_PATH', None)
        self.env.pop('NAVORIKA_FLAGSHIP_PREFLIGHT', None)
        self.env.update(PATH=str(self.bin) + os.pathsep + self.env['PATH'],
                        NAVORIKA_APP_DIR=str(self.app),
                        NAVORIKA_BACKUP_ROOT=str(self.root / 'backups'),
                        TEST_SERVICE_LOG=str(self.log), TEST_FAILURE='', NAVORIKA_MIN_FREE_GB='0')

    def git(self, cwd, *args):
        return subprocess.check_output(['git', *args], cwd=cwd, env=self.env,
                                       stderr=subprocess.DEVNULL, text=True).strip()

    def stub(self, name, body):
        path = self.bin / name
        path.write_text('#!/usr/bin/env bash\nset -eu\n' + body)
        path.chmod(0o755)

    def deploy(self, failure='', extra_env=None):
        env = dict(self.env, TEST_FAILURE=failure)
        if extra_env:
            env.update(extra_env)
        return subprocess.run(['bash', str(DEPLOY), self.target], cwd=self.root,
                              env=env, capture_output=True, text=True, timeout=30)

    def assert_old_release(self):
        self.assertEqual((self.app / 'release-source.txt').read_text(), 'old-source')
        self.assertEqual((self.app / '.next/marker').read_text(), 'old-build')
        self.assertEqual((self.app / 'node_modules/marker').read_text(), 'old-deps')
        self.assertEqual(self.git(self.app, 'rev-parse', 'HEAD'), self.old)
        self.assertEqual(self.git(self.app, 'branch', '--show-current'), 'main')

    def test_success_preserves_backup_and_installs_reviewed_release(self):
        result = self.deploy()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(self.git(self.app, 'rev-parse', 'HEAD'), self.target)
        self.assertEqual((self.app / '.next/marker').read_text(), 'new-build')
        self.assertEqual((self.app / 'node_modules/marker').read_text(), 'new-deps')
        self.assertTrue((self.app / '.next/sitemap-state.json').is_file())
        backup, = (self.root / 'backups').glob('release.*')
        self.assertEqual((backup / '.next/marker').read_text(), 'old-build')
        self.assertEqual((backup / 'node_modules/marker').read_text(), 'old-deps')
        self.assertEqual((backup / 'previous-commit').read_text().strip(), self.old)
        self.assertIn('SEO health check passed (consolidated): 149 sitemap URLs', result.stdout)
        self.assertIn('save', self.log.read_text())

    def test_explicit_step_path_wins_and_is_reused_on_next_release(self):
        result = self.deploy(extra_env={'STEP_TO_OBJ_PATH': str(self.new_step),
                                        'NAVORIKA_FLAGSHIP_PREFLIGHT': '1'})
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(self.preflight_log.read_text().splitlines(), [str(self.new_step)])
        self.assertEqual(self.step_state.read_text(), str(self.new_step))
        (self.source / 'release-source.txt').write_text('third-release')
        self.git(self.source, 'commit', '-am', 'Third release')
        self.target = self.git(self.source, 'rev-parse', 'HEAD')
        result = self.deploy()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(self.preflight_log.read_text().splitlines(), [str(self.new_step)] * 2)

    def test_invalid_explicit_path_does_not_fall_back(self):
        result = self.deploy(extra_env={'STEP_TO_OBJ_PATH': str(self.root / 'missing')})
        self.assertNotEqual(result.returncode, 0)
        self.assert_old_release()
        self.assertFalse(self.log.exists() and 'stop navorika' in self.log.read_text())

    def test_checked_in_or_symlinked_binary_is_rejected(self):
        binary = self.app / 'node_modules/step-to-obj'
        binary.write_text('#!/bin/sh\nexit 0\n')
        binary.chmod(0o755)
        link = self.root / 'engine-link'
        link.symlink_to(binary)
        result = self.deploy(extra_env={'STEP_TO_OBJ_PATH': str(link)})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('outside the checkout', result.stdout)
        self.assert_old_release()

    def test_failed_step_preflight_leaves_live_release_running(self):
        result = self.deploy('step_preflight', {'STEP_TO_OBJ_PATH': str(self.new_step)})
        self.assertNotEqual(result.returncode, 0)
        self.assert_old_release()
        self.assertNotIn('stop navorika', self.log.read_text())

    def test_failed_live_step_conversion_rolls_back_engine(self):
        result = self.deploy('step_http', {'STEP_TO_OBJ_PATH': str(self.new_step)})
        self.assertNotEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assert_old_release()
        self.assertEqual(self.step_log.read_text().splitlines(), [str(self.new_step), str(self.old_step)])
        self.assertEqual(self.step_state.read_text(), str(self.old_step))

    def test_rollback_clears_new_path_when_previous_effective_path_unset(self):
        self.step_state.unlink()
        module = self.app / 'node_modules/@next/env'
        module.mkdir(parents=True)
        (module / 'index.js').write_text('exports.loadEnvConfig = () => {};')
        result = self.deploy('step_http', {'STEP_TO_OBJ_PATH': str(self.new_step)})
        self.assertNotEqual(result.returncode, 0)
        self.assert_old_release()
        self.assertEqual(self.step_log.read_text().splitlines(), [str(self.new_step), ''])

    def test_dotenv_only_previous_path_is_restored(self):
        self.step_state.unlink()
        module = self.app / 'node_modules/@next/env'
        module.mkdir(parents=True)
        (module / 'index.js').write_text(
            'exports.loadEnvConfig = () => { process.env.STEP_TO_OBJ_PATH = ' +
            json.dumps(str(self.old_step)) + '; };')
        result = self.deploy('step_http', {'STEP_TO_OBJ_PATH': str(self.new_step)})
        self.assertNotEqual(result.returncode, 0)
        self.assert_old_release()
        self.assertEqual(self.step_log.read_text().splitlines(), [str(self.new_step), str(self.old_step)])

    def test_build_failure_leaves_live_release_running_and_unchanged(self):
        result = self.deploy('build')
        self.assertNotEqual(result.returncode, 0)
        self.assert_old_release()
        self.assertNotIn('stop navorika', self.log.read_text())

    def test_failed_health_check_restores_code_build_dependencies_and_policy(self):
        self.pm2_state.write_text('legacy')
        (self.app / '.env.production.local').write_text('NAVORIKA_SEO_POLICY=legacy\n')
        result = self.deploy('health', extra_env={'NAVORIKA_SEO_POLICY': 'consolidated'})
        self.assertNotEqual(result.returncode, 0)
        self.assert_old_release()
        self.assertIn('Rollback attempted', result.stdout)
        self.assertIn('restart navorika --update-env', self.log.read_text())
        self.assertEqual(self.pm2_policy_log.read_text().splitlines(), ['consolidated', 'legacy'])
        self.assertEqual(self.pm2_state.read_text(), 'legacy')
        self.assertEqual((self.app / '.env.production.local').read_text(), 'NAVORIKA_SEO_POLICY=legacy\n')

    def test_failed_seo_health_check_triggers_automatic_rollback(self):
        self.pm2_state.write_text('consolidated')
        for mode in ['seo_sitemap', 'seo_date', 'seo_home_noindex', 'seo_xrobots', 'seo_robots_txt', 'seo_bmr_index']:
            with self.subTest(mode=mode):
                self.setUp()
                self.pm2_state.write_text('legacy')
                result = self.deploy(mode, extra_env={'NAVORIKA_SEO_POLICY': 'consolidated'})
                self.assertNotEqual(result.returncode, 0, mode)
                self.assert_old_release()
                self.assertIn('Rollback attempted', result.stdout)
                self.assertEqual(self.pm2_state.read_text(), 'legacy')

    def test_switching_between_legacy_and_consolidated_policies_succeeds(self):
        (self.app / '.env.production.local').write_text('NAVORIKA_SEO_POLICY=legacy\n')
        legacy_res = self.deploy()
        self.assertEqual(legacy_res.returncode, 0, legacy_res.stdout + legacy_res.stderr)
        self.assertIn('Building with NAVORIKA_SEO_POLICY=legacy', legacy_res.stdout)
        self.assertIn('SEO health check passed (legacy): 2754 sitemap URLs', legacy_res.stdout)
        self.assertEqual(self.pm2_state.read_text(), 'legacy')

        # Switch back cleanly from legacy -> consolidated using commit-pinned deploy script
        (self.source / 'release-source.txt').write_text('third-release')
        self.git(self.source, 'commit', '-am', 'Third release')
        self.target = self.git(self.source, 'rev-parse', 'HEAD')
        self.git(self.app, 'fetch', 'origin', 'main')
        cons_res = self.deploy(extra_env={'NAVORIKA_SEO_POLICY': 'consolidated'})
        self.assertEqual(cons_res.returncode, 0, cons_res.stdout + cons_res.stderr)
        self.assertIn('SEO health check passed (consolidated): 149 sitemap URLs', cons_res.stdout)
        self.assertEqual(self.pm2_state.read_text(), 'consolidated')


if __name__ == '__main__':
    unittest.main()
