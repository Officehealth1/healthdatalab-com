// Plan 106 R1 — with the new layout on, a practitioner with NO client gets the same one-line page foot as one with
// clients, after their first steps and their "Customize your widget" box; the older heading and four steps are not
// drawn. The other three states (clients yes/no × layout on/off) are byte for byte the release head c642f90's.
// Run: node tests/release-fix-rows/test-no-client-fold.mjs   (from hdl-longevity-v2/; needs git history for c642f90)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const PD = 'hdl-longevity-v2/includes/sprint-4/class-hdlv2-practitioner-dashboard.php';
const ROOT = execFileSync('git', ['-C', here, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'r1-'));
const OLD = path.join(tmp, 'old.php');
fs.writeFileSync(OLD, execFileSync('git', ['-C', ROOT, 'show', 'c642f90:' + PD], { encoding: 'utf8' }));
const NOW = path.join(ROOT, PD);

let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) { pass++; console.log('PASS | ' + name); } else { fail++; console.log('FAIL | ' + name + (detail ? ' | ' + detail : '')); } };

const render = (file, opts, hasClients) => execFileSync('php', ['-r', `define('ABSPATH','/');$GLOBALS['opt']=${opts};
  function get_option($k,$d=false){return array_key_exists($k,$GLOBALS['opt'])?$GLOBALS['opt'][$k]:$d;}
  class HDLV2_Report_Names{static function say($k,$d){return $k==='paid'?'Longevity Report':'Comprehensive Report';}}
  function esc_html($s){return htmlspecialchars((string)$s,ENT_QUOTES);}function esc_url($s){return (string)$s;}function esc_attr($s){return htmlspecialchars((string)$s,ENT_QUOTES);}
  function apply_filters($h,$v){return $v;}function get_userdata($id){return (object)['first_name'=>'Sam','display_name'=>'Sam'];}
  $GLOBALS['wpdb']=new class{public $prefix='wp_';function prepare($q){return $q;}function get_row($q){return null;}};
  require '${file}';echo HDLV2_Practitioner_Dashboard::build_tutorial_html(1,${hasClients ? 'true' : 'false'});`], { encoding: 'utf8' });

const OFF = '[]', ON = "['hdlv2_ff_dashboard_layout'=>'1','hdlv2_ff_record_journey'=>'1']";
ok('R1.1 layout off, no client: byte for byte c642f90', render(NOW, OFF, false) === render(OLD, OFF, false));
ok('R1.2 layout off, with clients: byte for byte c642f90', render(NOW, OFF, true) === render(OLD, OFF, true));
ok('R1.3 layout on, with clients: byte for byte c642f90', render(NOW, ON, true) === render(OLD, ON, true));

const nc = render(NOW, ON, false);
const at = (s) => nc.indexOf(s);
ok('R1.4 layout on, no client: the one-line fold is drawn', nc.includes('<details class="hdlv2-pdt-unfold"><summary>How the assessment unfolds'));
ok('R1.5 and the "Customize your widget" box stays', nc.includes('id="hdlv2-pdt-config"'));
ok('R1.6 and the first steps stay (welcome, two cards)', /first client started/.test(nc) && nc.includes('Embed the widget') && nc.includes('Send a personal invite'));
ok('R1.7 the older heading and four steps are not drawn', !nc.includes('You release this stage') && !nc.includes('hdlv2-pdt-section-title'));
ok('R1.8 the guide link once', (nc.match(/Read guide &rarr;/g) || []).length === 1, String((nc.match(/Read guide &rarr;/g) || []).length));
ok('R1.9 order: first steps, then "Customize your widget", then the fold', at('Send a personal invite') < at('id="hdlv2-pdt-config"') && at('id="hdlv2-pdt-config"') < at('hdlv2-pdt-unfold'), [at('Send a personal invite'), at('id="hdlv2-pdt-config"'), at('hdlv2-pdt-unfold')].join(' < '));
ok('R1.10 the section opens and closes once', (nc.match(/<section class="hdlv2-pdt">/g) || []).length === 1 && (nc.match(/<\/section>/g) || []).length === 1);
ok('R1.11 the fold\'s three steps are the clients page\'s', nc.includes('Longevity Report &middot; one form') && nc.includes('Consultation &middot; Comprehensive Report'));

fs.rmSync(tmp, { recursive: true, force: true });
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
