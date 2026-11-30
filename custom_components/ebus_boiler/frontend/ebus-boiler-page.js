/**
 * Boiler — the page.
 *
 * One file, one shadow root, no build step, ported from the canvas design
 * "Boiler Module" (the source of truth for layout and wording). It reads
 * everything over the ebus_boiler/* websocket commands.
 *
 * Two rules of the stylesheet, kept from room_thermostat because breaking
 * either wrecks the look and neither is obvious:
 *   1. A border is ALWAYS var(--line), never var(--accent).
 *   2. Accent as text is var(--accent-ink), never var(--accent).
 * The phone layout uses container queries on .bp, exactly as the canvas does.
 */

const FONT_FACES = `
@font-face { font-family:Barlow; font-style:normal; font-weight:400; font-display:swap;
  src:url('/ebus_boiler/frontend/fonts/barlow-400.woff2') format('woff2'); }
@font-face { font-family:Barlow; font-style:normal; font-weight:500; font-display:swap;
  src:url('/ebus_boiler/frontend/fonts/barlow-500.woff2') format('woff2'); }
@font-face { font-family:Barlow; font-style:normal; font-weight:600; font-display:swap;
  src:url('/ebus_boiler/frontend/fonts/barlow-600.woff2') format('woff2'); }
@font-face { font-family:Barlow; font-style:normal; font-weight:700; font-display:swap;
  src:url('/ebus_boiler/frontend/fonts/barlow-700.woff2') format('woff2'); }
@font-face { font-family:'Roboto Mono'; font-style:normal; font-weight:400 500; font-display:swap;
  src:url('/ebus_boiler/frontend/fonts/roboto-mono-latin.woff2') format('woff2'); }`;

// @font-face inside a shadow root is ignored by Chromium, so the faces go in the document.
const installFonts = () => {
  const id = "ebus-boiler-fonts";
  if (document.getElementById(id)) return;
  const style = document.createElement("style");
  style.id = id;
  style.textContent = FONT_FACES;
  document.head.appendChild(style);
};

const STYLES = `
.save-state{font:400 13px/1.2 Barlow,sans-serif;color:var(--muted);white-space:nowrap}
.save-state.dirty{color:var(--accent-ink)}
.save-state.ok{color:var(--ok)}
button.save-state.bad{border:0;background:none;padding:0;color:var(--danger);text-decoration:underline;cursor:pointer;white-space:normal;text-align:right;max-width:280px}
.btn:disabled{opacity:.45;cursor:default}
.stp{display:inline-flex;align-items:stretch;flex:none;border:1px solid var(--line);border-radius:2px;background:var(--canvas)}
.stp input.inp{border:0;border-radius:0;width:68px;min-width:0;text-align:center;padding:0 4px;-moz-appearance:textfield;appearance:textfield}
.stp .inp::-webkit-outer-spin-button,.stp .inp::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
.stp .sb{width:36px;min-height:36px;border:0;background:var(--raised);color:var(--ink);font:500 18px/1 Barlow,sans-serif;cursor:pointer;touch-action:manipulation;-webkit-user-select:none;user-select:none;padding:0}
.stp .sb:first-child{border-right:1px solid var(--line)}
.stp .sb:last-child{border-left:1px solid var(--line)}
.stp .sb:disabled{color:var(--disabled);cursor:default}
.stp .sb:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.stp.err{border-color:var(--danger)}
.inpu{flex-wrap:wrap}
.ferr{flex-basis:100%;font:400 13px/1.4 Barlow,sans-serif;color:var(--danger)}
@container page (max-width:760px){.save-state{display:none}.save-state.ok,button.save-state.bad{display:inline;max-width:150px}}
.bp{--canvas:#0E1012;--surface:#171B1F;--raised:#242B33;--wash:#33200F;--ink:#F2F5F7;--muted:#949CA3;--disabled:#4A5158;--line:#2F373E;--accent:#F36D21;--accent-ink:#FF9455;--on-accent:#0E1012;--danger:#D24A3F;--ok:#34C759;--ok-wash:#12301E;--pending:#FF9500;--c-flow:#F36D21;--c-return:#5B9BEF;--c-set:#F2F5F7;--c-flame:#FF9500;--c-base:#3A434C;--c-hw:#B08CF0;--danger-wash:#3A1714;--c-fsup:#E0B84A;--c-fret:#4FB3A0;
min-height:100%;background:var(--canvas);color:var(--ink);font:400 14px/1.5 Barlow,system-ui,sans-serif;font-variant-numeric:tabular-nums}
.bp.light{--canvas:#EFF1EE;--surface:#FFFFFF;--raised:#E4E7E2;--wash:#FFE4D4;--ink:#14171A;--muted:#636A65;--disabled:#A8ADA6;--line:#C7CCC6;--accent-ink:#C9560F;--on-accent:#FFFFFF;--danger:#C0392B;--ok:#147A4D;--ok-wash:#DFF7EB;--c-return:#2E6FE0;--c-set:#14171A;--c-flame:#D97A00;--c-base:#C9CEC8;--c-hw:#7A4FD0;--danger-wash:#FBE3E0;--c-fsup:#A8780A;--c-fret:#1F8A75}
.bp *,.bp *::before,.bp *::after{box-sizing:border-box}
.bp{container:page / inline-size}
.bp button,.bp input,.bp select{font-family:Barlow,system-ui,sans-serif;font-variant-numeric:tabular-nums}
.appbar{min-height:56px;display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:0 32px;border-bottom:1px solid var(--line)}
.mark{width:8px;height:8px;background:var(--accent);flex:none}
.appname{font:700 15px/1 Barlow}
.spacer{flex:1}
.id{font:500 12px/1.4 'Roboto Mono',monospace;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tabs{height:44px;display:flex;padding:0 32px;border-bottom:1px solid var(--line);overflow-x:auto}
.tabs button{height:100%;border:0;border-radius:0;background:transparent;color:var(--muted);padding:0 16px;font:600 14px/1 Barlow;cursor:pointer}
.tabs button:hover{color:var(--ink)}
.tabs button.active{color:var(--ink);box-shadow:inset 0 -2px 0 var(--accent)}
.btn{height:36px;padding:0 16px;display:inline-flex;align-items:center;gap:8px;border:1px solid var(--line);border-radius:2px;background:var(--raised);color:var(--ink);font:600 14px/1 Barlow;cursor:pointer;white-space:nowrap}
.btn.primary{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
.btn.quiet{background:transparent;border-color:transparent;color:var(--muted)}
.btn.sm{height:28px;padding:0 12px;font-size:13px}
.btn:focus-visible,.tabs button:focus-visible,.seg button:focus-visible,.bp input:focus-visible,.bp select:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
main{max-width:1180px;margin:0 auto;padding:32px;display:flex;flex-direction:column;gap:32px}
section{min-width:0}
.sl{font:600 11px/1 Barlow;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);margin-bottom:12px;height:14px;display:flex;align-items:center;gap:10px;white-space:nowrap;overflow:hidden}
.sl .est{letter-spacing:0;text-transform:none;font-weight:400;font-size:12px;overflow:hidden;text-overflow:ellipsis}
.band{border:1px solid var(--line);background:var(--surface)}
.band > * + *{border-top:1px solid var(--line)}
.band > .legend,.band > .chartnote{border-top:0}
.row{min-height:44px;display:flex;align-items:center;gap:12px;padding:8px 20px}
.row.tall{min-height:60px;padding:12px 20px}
.row.tall .grow{display:flex;flex-direction:column;gap:4px}
.row > .val{flex:none;text-align:right}
.row .grow{flex:1;min-width:0}
.row .sub{font:400 13px/1.4 Barlow;color:var(--muted)}
.row.selected{background:var(--wash);box-shadow:inset 3px 0 0 var(--accent)}
.status{flex:none;padding:5px 10px;border-radius:999px;font:600 11px/1 Barlow;letter-spacing:.12em;text-transform:uppercase}
.status.online{background:var(--ok-wash);color:var(--ok)}
.status.waiting{background:var(--wash);color:var(--pending)}
.status.offline{background:var(--raised);color:var(--muted)}
.grid{display:grid;gap:1px;background:var(--line);border:1px solid var(--line)}
.g4{grid-template-columns:repeat(4,minmax(0,1fr))}
.g5{grid-template-columns:repeat(5,minmax(0,1fr))}
.g2{grid-template-columns:repeat(2,minmax(0,1fr))}
.cell{background:var(--surface);padding:16px 20px;display:flex;flex-direction:column;gap:6px;min-width:0}
.lbl{font:600 11px/1 Barlow;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}
.big{font:700 30px/1.1 Barlow}
.read{font:700 20px/1.2 Barlow}
.unit{font:600 15px/1 Barlow;color:var(--muted);margin-left:2px}
.small{font:400 13px/1.45 Barlow;color:var(--muted)}
.meter{height:6px;background:var(--raised);position:relative;margin-top:4px}
.meter > div{position:absolute;inset:0 auto 0 0;background:var(--accent)}
.split{display:flex;flex-wrap:wrap;align-items:stretch;gap:24px}
.split > *{flex:1 1 420px;min-width:0;display:flex;flex-direction:column}
.split > * > .band,.split > * > .grid,.split > * > .notlinked{flex:1}
.rq{display:grid;grid-template-columns:minmax(0,1fr) 64px 56px;align-items:center;gap:16px}
.rq .read{font-size:17px;text-align:right}
.rq .small{text-align:right}
.rrow{display:grid;grid-template-columns:minmax(0,1fr) 52px 64px 104px;align-items:center;gap:12px}
.rrow .name{min-width:0}
.rrow .name .ttl{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rrow .t{text-align:right}
.status.dimpill{background:none;box-shadow:inset 0 0 0 1px var(--line);color:var(--muted)}
.rrow .status{justify-self:end;min-width:96px;text-align:center}
.chart{padding:16px 20px 12px}
.plot{position:relative;height:180px;margin-left:34px}
.plot svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.ylab{position:absolute;left:-34px;width:28px;text-align:right;font:400 11px/1 Barlow;color:var(--muted);transform:translateY(-50%)}
.xax{display:flex;justify-content:space-between;margin:8px 0 0 34px;font:400 11px/1 Barlow;color:var(--muted)}
.mod{position:relative;height:48px;margin:10px 0 0 34px;background:var(--raised)}
.mod svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.mod .ylab{font-size:10px}
.mod .minlab{position:absolute;right:4px;top:0;transform:translateY(-110%);font:400 11px/1 Barlow;color:var(--muted);white-space:nowrap}
.lg{display:inline-flex;align-items:center;gap:6px;background:none;border:1px solid var(--line);border-radius:2px;padding:4px 8px;color:var(--muted);font:400 12px/1 Barlow;cursor:pointer}
.lg-hint{align-self:center}
.lg.off{opacity:.55;text-decoration:line-through}
.lg:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.chartnote{padding:0 20px 14px}
.flame{display:flex;height:10px;margin:10px 0 0 34px;background:var(--raised)}
.flame > div{flex:1}
.flame > div.on{background:var(--c-flame)}
.legend{display:flex;flex-wrap:wrap;gap:16px;padding:0 20px 14px;font:400 12px/1 Barlow;color:var(--muted)}
.legend span{display:inline-flex;align-items:center;gap:6px}
.sw{width:14px;height:3px;display:inline-block}
.sw.box{height:10px;width:10px}
.loops{display:flex;flex-wrap:wrap;gap:4px}
.loops > div{width:22px;height:22px;display:flex;align-items:center;justify-content:center;font:500 11px/1 'Roboto Mono',monospace;background:var(--raised);color:var(--muted)}
.loops > div.open{background:var(--c-return);color:#0E1012}
.seg{display:inline-flex;border:1px solid var(--line);border-radius:2px;overflow:hidden}
.seg button{height:32px;border:0;border-right:1px solid var(--line);background:var(--surface);color:var(--muted);padding:0 14px;font:600 13px/1 Barlow;cursor:pointer}
.seg button:last-child{border-right:0}
.seg button.on{background:var(--accent);color:var(--on-accent)}
.toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:12px}
.dd{position:relative;display:inline-block}
.dd-btn{height:36px;padding:0 32px 0 12px;background:var(--canvas);border:1px solid var(--line);border-radius:2px;font:500 14px/1 Barlow,sans-serif;color:var(--ink);position:relative;white-space:nowrap;cursor:pointer;text-align:left}
.dd-btn::after{content:'▾';position:absolute;right:12px;top:50%;transform:translateY(-50%);color:var(--muted)}
.dd.open .dd-btn,.dd-btn:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.dd.disabled .dd-btn{opacity:.45;cursor:default}
.dd-scrim{position:fixed;inset:0;z-index:19}
.dd-menu{position:absolute;top:calc(100% + 4px);left:0;min-width:100%;z-index:20;background:var(--raised);border:1px solid var(--line);border-radius:2px;padding:4px 0;box-shadow:0 8px 24px rgba(0,0,0,.35)}
.bp.light .dd-menu{box-shadow:0 8px 24px rgba(0,0,0,.12)}
.dd-opt{display:flex;align-items:center;gap:12px;height:36px;padding:0 16px 0 36px;position:relative;color:var(--ink);white-space:nowrap;cursor:pointer}
.dd-opt:hover{background:var(--surface)}
.dd-opt.on{background:var(--wash);box-shadow:inset 3px 0 0 var(--accent)}
.dd-opt.on::before{content:'✓';position:absolute;left:14px;color:var(--accent-ink)}
.dd-opt .meta{margin-left:auto;color:var(--muted);font:500 12px/1 'Roboto Mono',monospace}
.check{display:inline-flex;align-items:center;gap:8px;font:400 13px/1 Barlow;color:var(--ink);cursor:pointer}
.check input{width:16px;height:16px;accent-color:#F36D21;margin:0}
.delta{font:600 12px/1 Barlow}
.delta.good{color:var(--ok)}
.delta.bad{color:var(--danger)}
.bars{display:flex;align-items:flex-end;gap:10px;height:160px;margin-left:34px;position:relative}
.bars .day{flex:1;display:flex;align-items:flex-end;justify-content:center;gap:3px;height:100%}
.bars .b{width:40%;max-width:22px}
.bars .b.cur{background:var(--accent)}
.bars .b.base{background:var(--c-base)}
.days{display:flex;gap:10px;margin:8px 0 0 34px;font:400 11px/1 Barlow;color:var(--muted)}
.days > div{flex:1;text-align:center}
.hrow{display:grid;grid-template-columns:110px minmax(0,1fr) 64px;align-items:center;gap:12px;padding:8px 20px}
.burns{padding:12px 0}
.burns .note{padding:8px 20px 4px}
.htrack{display:flex;flex-direction:column;gap:3px}
.htrack > div{height:10px}
.stack{display:flex;flex-direction:column-reverse;width:46%;max-width:28px}
.form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;padding:20px}
.field{display:flex;flex-direction:column;gap:6px;min-width:0}
.field .fl{font:600 12px/1 Barlow;color:var(--muted)}
.field .hint{font:400 12px/1.5 Barlow;color:var(--muted)}
.inp{height:36px;padding:0 10px;border:1px solid var(--line);border-radius:2px;background:var(--canvas);color:var(--ink);font:400 14px/1 Barlow;width:100%}
.inpu{display:flex;align-items:center;gap:8px}
.inpu .inp{width:96px}
.notlinked{display:flex;align-items:center;gap:12px;padding:14px 20px;border:1px dashed var(--line);color:var(--muted);font:400 13px/1.4 Barlow}
/* Info helper: a 20 px "i" after any code or term; tap opens an explanation. Shared spec across Boiler, UFH and Room Thermostat. */
.info-wrap{position:relative;display:inline-flex;align-items:center;vertical-align:middle;margin-left:6px;flex:none}
.info{position:relative;width:20px;height:20px;padding:0;border:1px solid var(--line);border-radius:50%;background:transparent;color:var(--muted);font:600 12px/1 Barlow,sans-serif;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:none}
.info::before{content:'';position:absolute;inset:-12px}
.info:hover{color:var(--ink);border-color:var(--muted)}
.info:focus{outline:none}
.info:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.info-wrap:has(.info-pop) .info{outline:none;color:var(--ink);border-color:var(--muted)}
.info-pop{position:absolute;top:calc(100% + 8px);left:-8px;z-index:20;width:max-content;max-width:min(300px,calc(100vw - 32px));background:var(--raised);border:1px solid var(--line);border-radius:2px;padding:12px 14px;box-shadow:0 8px 24px rgba(0,0,0,.35);font:400 13px/1.45 Barlow,sans-serif;color:var(--ink);letter-spacing:0;text-transform:none;white-space:normal;text-align:left}
.bp.light .info-pop{box-shadow:0 8px 24px rgba(0,0,0,.12)}
.info-pop.r{left:auto;right:-8px}
.info-pop b{display:block;font:600 14px/1.3 Barlow,sans-serif;margin-bottom:4px}
.codeline{display:flex;align-items:center}
.code{flex:none;font:500 13px/1 'Roboto Mono',monospace;color:var(--ink)}
.status.critical{background:var(--danger-wash);color:var(--danger)}
.status.sev{min-width:84px;text-align:center}
.fault{border:1px solid var(--line);background:var(--surface);box-shadow:inset 3px 0 0 var(--danger);padding:16px 20px;display:flex;flex-direction:column;gap:10px}
.fhead{display:flex;flex-wrap:wrap;align-items:center;gap:12px}
.frow{display:grid;grid-template-columns:96px minmax(0,1fr);gap:12px;align-items:baseline}
.pause{color:var(--pending);display:flex;align-items:center}
.kpinote{margin-top:10px}
.log{align-items:flex-start}
.log .time{flex:none;width:44px;padding-top:2px;font:500 13px/1.4 'Roboto Mono',monospace;color:var(--muted)}
.log .src{flex:none;width:120px;text-align:right;padding-top:2px}
.ctr{display:grid;grid-template-columns:minmax(0,1fr) 96px 96px;gap:12px}
.ctr .v{text-align:right}
.ctr .nm{display:flex;align-items:center;min-width:0}
.ref .code{width:44px}
.ref .tag{flex:none;width:96px;text-align:right}
.dim{opacity:.5;pointer-events:none}
@container page (max-width:760px){
 .appbar,.tabs{padding-left:16px;padding-right:16px}
 main{padding:20px 16px;gap:24px}
 .row,.row.tall{padding-left:16px;padding-right:16px}
 .rrow{grid-template-columns:minmax(0,1fr) 44px 52px 88px;gap:8px}
 .rrow .status{min-width:84px}
 .rq{gap:12px}
 .split{gap:24px}
 .split > *{flex-basis:100%}
 .toolbar .spacer{flex-basis:100%;height:0}
 .g4,.g5{grid-template-columns:repeat(2,minmax(0,1fr))}
 .g5 > :last-child:nth-child(odd){grid-column:span 2}
 .form{grid-template-columns:minmax(0,1fr)}
 .cell{padding:14px 16px}
 .big{font-size:26px}
 .hrow{grid-template-columns:76px minmax(0,1fr) 56px;padding:8px 16px}
 .burns .note{padding:8px 16px 4px}
 .chart{padding:14px 16px 10px}
 .hide-sm{display:none}
 .fault{padding:14px 16px}
 .frow{grid-template-columns:minmax(0,1fr)}
 .ctr{grid-template-columns:minmax(0,1fr) 72px 72px}
 .log .src{display:none}
 .ref .tag{width:auto}
}

.bc{--gl:34px;--gr:84px;padding:16px 20px 12px}
.bc-top{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;margin-bottom:10px}
.bc-top .small{flex:1 1 260px;min-width:0}
.bc-read{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;min-height:40px;padding:8px 12px;background:var(--canvas);border:1px solid var(--line);margin-bottom:14px;font:400 13px/1.3 Barlow}
.bc-t{font:500 13px/1 'Roboto Mono',monospace;color:var(--ink)}
.bc-lbl{color:var(--ink)}
.bc-v{display:inline-flex;align-items:center;gap:6px;color:var(--muted);white-space:nowrap}
.bc-v b{color:var(--ink);font-weight:600;font-variant-numeric:tabular-nums}
.bc-stack{position:relative}
.bc-pt{font:600 10px/1 Barlow;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);margin:0 0 6px var(--gl)}
.bc-p{position:relative;margin:0 var(--gr) 16px var(--gl)}
.bc-p svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.bc-rl{position:absolute;left:calc(100% + 8px);transform:translateY(-50%);font:600 11px/1 Barlow;white-space:nowrap;font-variant-numeric:tabular-nums}
.bc-ref{position:absolute;left:6px;transform:translateY(-130%);font:400 10px/1 Barlow;color:var(--muted);white-space:nowrap;pointer-events:none}
.bc-pl{position:absolute;top:3px;font:400 10px/1 Barlow;color:var(--muted);white-space:nowrap;pointer-events:none}
.bc-note{margin:-10px var(--gr) 16px var(--gl)}
.bc-x{position:absolute;top:0;bottom:0;width:0;border-left:1px dashed var(--ink);opacity:.6;pointer-events:none;z-index:2}
.bc-snap{position:absolute;top:0;bottom:0;left:var(--gl);right:var(--gr);display:flex;z-index:3}
.bc-snap button{flex:1;min-width:0;border:0;background:transparent;padding:0;cursor:crosshair}
.bc-snap button:hover{background:rgba(127,127,127,.08)}
.bc-snap button:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.bc-ev{position:relative;height:28px;margin:0 var(--gr) 0 var(--gl);border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.evw{position:absolute;top:50%;width:12px;height:12px;margin:-6px 0 0 -6px;display:block}
.evm{display:block;width:12px;height:12px;padding:0;border:2px solid var(--surface);transform:rotate(45deg);cursor:pointer;position:relative}
.evm::before{content:'';position:absolute;inset:-12px}
.evm:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.evm.k-flow{background:var(--c-flow)}
.evm.k-loop{background:var(--c-fret)}
.evm.k-hw{background:var(--c-hw)}
.evw .info-pop{top:calc(100% + 10px)}
.bc-xax{position:relative;height:14px;margin:8px var(--gr) 0 var(--gl);font:400 11px/1 Barlow;color:var(--muted)}
.bc-xax span{position:absolute;top:0;white-space:nowrap}
.sw.dash{background:none;border-top:2px dashed var(--c-set);height:0}
.sw.tint{background:var(--muted);opacity:.35}
.sw.dia{width:9px;height:9px;transform:rotate(45deg)}
@container page (max-width:760px){
 .bc{--gr:62px;padding:14px 12px 10px}
 .bc-rl{font-size:10px}
 .bc-xax span.m{display:none}
}

/* ===== phone patterns (shared by all modules) ===== */
@container page (max-width:760px){
 .sl{height:auto;min-height:14px;white-space:normal;flex-wrap:wrap;row-gap:4px}
 .sl .est{line-height:1.4}
 .status{white-space:nowrap}
 .appbar{flex-wrap:nowrap;gap:8px}
 .appname{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
 .appbar .btn{flex:none}
 .row{flex-wrap:wrap}
 .row > .grow{flex:1 1 220px}
 .row.tall:has(> .status.sev){display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:12px;row-gap:6px;align-items:center}
 .row.tall:has(> .status.sev) > .status.sev{grid-column:1;grid-row:1;justify-self:start;min-width:0}
 .row.tall:has(> .status.sev) > .grow{grid-column:1 / -1;grid-row:2}
 .row.tall:has(> .status.sev) > :not(.status):not(.grow){grid-column:2;grid-row:1;justify-self:end}

 .rrow{grid-template-columns:auto auto minmax(0,1fr);row-gap:6px}
 .rrow .name{grid-column:1 / -1}
 .rrow .name .ttl{white-space:normal}
 .rrow .status{min-width:0}
}

:host{display:block;height:100%}
.bp{min-height:100%;overflow-x:clip}
.appbar{min-height:calc(56px + env(safe-area-inset-top, 0px));padding-top:env(safe-area-inset-top, 0px)}
main{padding-bottom:calc(40px + env(safe-area-inset-bottom, 0px))}
.info-pop.r{left:auto;right:-8px}
.tog{flex:none;display:inline-flex;align-items:center;gap:10px;background:none;border:0;padding:0;cursor:pointer;color:var(--ink);font:600 13px/1 Barlow}
.tog .track{position:relative;width:44px;height:26px;border-radius:13px;background:var(--raised);border:1px solid var(--line);transition:background .15s}
.tog .track::after{content:"";position:absolute;top:2px;left:2px;width:20px;height:20px;border-radius:50%;background:var(--muted);transition:transform .15s,background .15s}
.tog.on .track{background:var(--accent);border-color:var(--accent)}
.tog.on .track::after{transform:translateX(18px);background:var(--on-accent)}
.tog:focus-visible .track{outline:2px solid var(--accent);outline-offset:2px}
.confirm{display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:14px 20px;background:var(--wash)}
.confirm .grow{flex:1 1 220px}
.cmpnote{margin:-8px 0 0;max-width:760px}
.charthint{color:var(--muted);font:400 12px/1.4 Barlow;margin-left:auto}
.bc-stack{touch-action:pan-y;cursor:grab}
.bc-ctl{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.seg.zoom button{min-width:36px;font-size:16px;padding:0 10px}
.seg.zoom button:disabled{color:var(--disabled);cursor:default}
.bc-stack.dragging{cursor:grabbing}
.daysscroll{overflow-x:auto;-webkit-overflow-scrolling:touch}
.daysscroll .chart{min-width:calc(var(--n) * 30px)}
.day.est .stack{opacity:.45}
.day.takeover{box-shadow:-1px 0 0 0 var(--accent-ink)}
.empty{padding:20px 16px;color:var(--muted)}
@container page (max-width:760px){.bc-xax span.alt{display:none}.row.ref > .grow{flex:1 1 0}}
.askrow{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.ask{display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:2px;background:var(--wash);color:var(--accent-ink);font:600 13px/1 Barlow,sans-serif}
.ask.none{background:var(--raised);color:var(--muted)}
.loops .lt{width:28px;height:28px;display:flex;align-items:center;justify-content:center;border:0;border-radius:2px;font:500 12px/1 'Roboto Mono',monospace;background:var(--raised);color:var(--muted);cursor:pointer}
.loops .lt.open{background:var(--c-return);color:#0E1012}
.loops .info-wrap{margin-left:0}
.hatched{background-image:repeating-linear-gradient(45deg,transparent 0 3px,rgba(255,255,255,.18) 3px 5px)}
.pbar{gap:10px}
.pgroup{position:relative;display:inline-flex;gap:4px;align-items:center;min-width:0}
.pnav{width:36px;padding:0;justify-content:center;font-size:16px}
.pnav:disabled{color:var(--disabled);cursor:default}
.pbtn{min-width:0;font-weight:600;overflow:hidden;text-overflow:ellipsis}
.rpanel{position:absolute;top:calc(100% + 8px);left:0;z-index:30;display:grid;width:max-content;grid-template-columns:220px auto;background:var(--surface);border:1px solid var(--line);box-shadow:0 8px 24px rgba(0,0,0,.35);max-width:calc(100vw - 32px)}
.rpresets{display:flex;flex-direction:column;padding:8px;border-right:1px solid var(--line);gap:2px}
.rptitle{font:600 11px/1 Barlow,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);padding:8px 10px 6px}
.rpresets button{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:left;padding:8px 10px;border:0;border-radius:2px;background:none;color:var(--ink);font:400 14px/1.2 Barlow,sans-serif;cursor:pointer}
.rpresets button .meta{font-size:12px;color:var(--muted)}
.rpresets button.on{background:var(--wash);box-shadow:inset 3px 0 0 var(--accent)}
.rpresets button:disabled{color:var(--disabled);cursor:default}
.rpresets button:disabled .meta{color:var(--disabled)}
.rcals{display:flex;flex-direction:column;min-width:0}
.rmonths{display:flex;gap:24px;padding:16px 20px}
.rmh{display:flex;align-items:center;justify-content:space-between;gap:8px;font:600 14px/1 Barlow,sans-serif;margin-bottom:12px;min-height:28px}
.rmh button{width:28px;height:28px;border:0;background:none;color:var(--ink);font-size:16px;cursor:pointer;border-radius:2px}
.rmh button:disabled{visibility:hidden}
.rmonth.second .rmh button[data-v="-1"]{visibility:hidden}
.rgrid{display:grid;grid-template-columns:repeat(7,36px);gap:2px}
.rgrid .dow{font:600 11px/1 Barlow,sans-serif;color:var(--muted);text-align:center;padding:6px 0}
.rgrid button{height:36px;border:0;background:none;color:var(--ink);font:400 14px/1 Barlow,sans-serif;cursor:pointer;border-radius:2px;font-variant-numeric:tabular-nums}
.rgrid button.in{background:var(--wash)}
.rgrid button.end{background:var(--accent);color:var(--on-accent);font-weight:700}
.rgrid button.today{box-shadow:inset 0 0 0 1px var(--line)}
.rgrid button:disabled{color:var(--disabled);cursor:default}
.rgrid .blank{visibility:hidden}
.rfoot{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 20px;border-top:1px solid var(--line)}
.rfoot .small{min-width:0;flex:1 1 180px}
@container page (max-width:760px){
 .pbar{flex-wrap:wrap}
 .rpanel{position:fixed;left:0;right:0;top:auto;bottom:0;width:auto;max-width:none;max-height:88vh;overflow:auto;grid-template-columns:1fr;border-radius:12px 12px 0 0;padding-bottom:env(safe-area-inset-bottom, 0px)}
 .rpresets{flex-direction:row;flex-wrap:wrap;border-right:0;border-bottom:1px solid var(--line);gap:6px}
 .rptitle{width:100%}
 .rpresets button{border:1px solid var(--line);padding:8px 12px}
 .rpresets button .meta{display:none}
 .rmonths{justify-content:center;padding:16px}
 .rmonth.first{display:none}
 .rmonth.second .rmh button[data-v="-1"]:not(:disabled){visibility:visible}
 .pgroup .dd-scrim{background:rgba(0,0,0,.5);z-index:29}
 .rmonth{flex:1;max-width:420px}
 .rgrid{grid-template-columns:repeat(7,minmax(36px,1fr))}
 .rfoot{padding:12px 16px}
}
`;

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---- Settings kit, shared by the Boiler and Underfloor heating pages -------------------------
const LOST = "Lost the connection to Home Assistant, reconnecting…";
// Home Assistant rejects in several shapes: {code, message}, {error: {code, message}}, a number.
const errText = (err) => {
  if (err == null) return "Something went wrong.";
  if (typeof err === "string") return err;
  const msg = err.message || err.error?.message || "";
  if (err === 3 || err.code === 3 || err.error?.code === 3 || /connection lost/i.test(msg)) return LOST;
  return msg || (typeof err.code === "string" ? err.code : "") || "Home Assistant refused the request.";
};
const errCode = (err) => (typeof err?.code === "string" ? err.code : typeof err?.error?.code === "string" ? err.error.code : "");
// Unsaved changes = leaves of the draft that differ from what is saved; changing one back makes it 0.
const countDiff = (a, b) => {
  if (a === b) return 0;
  const oa = a !== null && typeof a === "object", ob = b !== null && typeof b === "object";
  if (!oa || !ob) return (a ?? null) === (b ?? null) || (a != null && b != null && Number(a) === Number(b) && !isNaN(Number(a))) ? 0 : 1;
  if (Array.isArray(a) || Array.isArray(b)) return JSON.stringify(a) === JSON.stringify(b) ? 0 : 1;
  let n = 0;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) n += countDiff(a[k], b[k]);
  return n;
};
// A number as typed: "42,5" is 42.5 (a comma keyboard); empty or not a number is null.
const parseNum = (raw) => { const t = String(raw ?? "").trim().replace(",", "."); const v = t === "" ? NaN : Number(t); return Number.isFinite(v) ? v : null; };
// The temperature axis: every reading inside, on even degrees; no readings at all is 30–60 °C, never upside down.
const tempRange = (series) => { let lo = Infinity, hi = -Infinity; for (const a of series) for (const v of a) if (v != null && Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } return lo > hi ? [30, 60] : [Math.floor((lo - 1) / 2) * 2, Math.ceil((hi + 1) / 2) * 2]; };
// Step, lowest and highest for each number field: bigger steps for bigger numbers.
const LIMITS = {
  flow_manual: [1, 30, 75], flow_low: [1, 30, 75], flow_high: [1, 30, 75], flow_unlinked: [1, 30, 75], hot_water: [1, 35, 55],
  "adaptive.base": [1, 30, 75], "adaptive.step": [0.5, 0.5, 10], "adaptive.too_slow": [0.1, 0, 2], "adaptive.wait_min": [5, 5, 240],
  "adaptive.ceiling": [1, 30, 75], "adaptive.back_within": [0.1, 0, 2],
};
const TABS = { now: "Now", history: "History", settings: "Settings" };
const tabFromHash = () => TABS[(location.hash || "").slice(1).toLowerCase()] || null;
// − / + around a number input. step, min and max are in the units shown.
const stepperHtml = (inputHtml, { min = null, max = null, value = null, err = "" } = {}) => {
  const v = value === "" || value == null ? null : Number(value);
  return `<span class="stp${err ? " err" : ""}"><button type="button" class="sb" data-sb="-1" aria-label="Less"${v != null && min != null && v <= min ? " disabled" : ""}>−</button>${inputHtml}<button type="button" class="sb" data-sb="1" aria-label="More"${v != null && max != null && v >= max ? " disabled" : ""}>+</button></span>`;
};
const ferrHtml = (err) => (err ? `<span class="ferr" role="alert">${esc(err)}</span>` : "");
const f1 = (v) => (v == null ? "—" : Number(v).toFixed(1));
const hhmm = (t) => {
  const d = new Date(t * 1000);
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
};
const ago = (t) => {
  if (t == null) return "never";
  const s = Math.max(0, Math.round(Date.now() / 1000 - t));
  return s < 90 ? s + " s ago" : Math.round(s / 60) + " min ago";
};
const BURNING = { "S.04": "h", "S.46": "h", "S.58": "h", "S.14": "w", "S.24": "w" };
const RESTART = { resume: "Resume", always_on: "Always on", always_off: "Always off" };
const RESTART_TEXT = { resume: "resumes last state", always_on: "always on", always_off: "always off" };
const SEV = { critical: ["status sev critical", "Critical"], warning: ["status sev waiting", "Warning"], info: ["status sev offline", "Info"] };
const HOUSE_PILL = { Heating: "status waiting", "Hot water": "status waiting", Waiting: "status offline", Idle: "status offline", Fault: "status critical" };
// Calendar days as local ISO strings ("2026-11-28"); noon avoids DST edges.
const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dOf = (iso) => new Date(iso + "T12:00");
const addDays = (iso, n) => { const d = dOf(iso); d.setDate(d.getDate() + n); return isoOf(d); };
const addMonths = (iso, n) => { const d = dOf(iso); d.setDate(1); d.setMonth(d.getMonth() + n); return isoOf(d); };
const monthEnd = (iso) => { const d = dOf(iso); d.setMonth(d.getMonth() + 1, 0); return isoOf(d); };
const daysIn = (a, b) => Math.round((dOf(b) - dOf(a)) / 86400000) + 1;
const MON = (iso) => dOf(iso).toLocaleDateString([], { month: "short" });
const dayMon = (iso) => `${dOf(iso).getDate()} ${MON(iso)}`;
const monthName = (iso, withYear) => dOf(iso).toLocaleDateString([], withYear ? { month: "long", year: "numeric" } : { month: "long" });
const fmtRange = (a, b) => {
  if (a === b) return dayMon(a);
  const thisYear = String(new Date().getFullYear());
  if (a.endsWith("-01") && b === monthEnd(a)) return monthName(a, !a.startsWith(thisYear));
  if (a.slice(0, 7) === b.slice(0, 7)) return `${dOf(a).getDate()} – ${dayMon(b)}`;
  return `${dayMon(a)} – ${dayMon(b)}`;
};
const minIso = (a, b) => (a < b ? a : b);
const maxIso = (a, b) => (a > b ? a : b);

// What each control state means, for the (i) beside the pill. The current one comes first.
const CONTROL_EXPLAIN = {
  controlled: "Controlled — Home Assistant sends the boiler its flow temperature every minute, and the last one arrived less than 3 min ago.",
  falling_back: "Falling back — Home Assistant is still in control, but no command has arrived for 3 min or more (ebusd or the eBUS adapter did not answer). The boiler keeps the last command for about 15 min, so the house stays warm; only after that does it return to its own settings. A short spell is usually a busy or weak Wi-Fi link to the adapter and clears on its own.",
  own_settings: "Own settings — control is switched off. Nothing is sent, and the boiler runs on its own buttons and room-thermostat terminals.",
};

const CONTROL = {
  controlled: ["Controlled", "status online", "Controlled by Home Assistant", "Setpoint sent every 60 s. The boiler follows it."],
  own_settings: ["Own settings", "status offline", "Boiler's own settings", "Control is off. The boiler runs on its own buttons."],
  falling_back: ["Falling back", "status waiting", "No command for a while", "ebusd is not answering. The boiler returns to its own settings about 15 min after the last command."],
};

// Make `target`'s children look like `source`'s, touching only what differs.
// Nodes are matched by position; a focused input keeps what is being typed.
function morphChildren(target, source) {
  const a = Array.from(target.childNodes);
  const b = Array.from(source.childNodes);
  for (let i = 0; i < b.length; i++) {
    if (!a[i]) { target.appendChild(b[i].cloneNode(true)); continue; }
    morphNode(a[i], b[i]);
  }
  for (let i = a.length - 1; i >= b.length; i--) target.removeChild(a[i]);
}

function morphNode(old, fresh) {
  if (old.nodeType !== fresh.nodeType || old.nodeName !== fresh.nodeName) {
    old.replaceWith(fresh.cloneNode(true));
    return;
  }
  if (old.nodeType === Node.TEXT_NODE || old.nodeType === Node.COMMENT_NODE) {
    if (old.nodeValue !== fresh.nodeValue) old.nodeValue = fresh.nodeValue;
    return;
  }
  if (old.nodeType !== Node.ELEMENT_NODE) return;
  const focused = old === old.getRootNode().activeElement && (old.tagName === "INPUT" || old.tagName === "SELECT");
  for (const { name } of Array.from(old.attributes)) if (!fresh.hasAttribute(name)) old.removeAttribute(name);
  for (const { name, value } of Array.from(fresh.attributes)) {
    if (focused && name === "value") continue;
    if (old.getAttribute(name) !== value) old.setAttribute(name, value);
  }
  if (old.tagName === "INPUT" && !focused) {
    if (old.type === "checkbox") old.checked = fresh.hasAttribute("checked");
    else if (fresh.hasAttribute("value") && old.value !== fresh.getAttribute("value")) old.value = fresh.getAttribute("value");
  }
  if (old.tagName === "STYLE") {
    if (old.textContent !== fresh.textContent) old.textContent = fresh.textContent;
    return;
  }
  morphChildren(old, fresh);
}

class EbusBoilerPage extends HTMLElement {
  constructor() {
    super();
    this._root = this.attachShadow({ mode: "open" });
    this._s = { tab: tabFromHash() || "Now", openInfo: null, hidden: new Set(), nowRange: "6h", cross: null, ref: "status", period: null, cmp: { preset: "default" }, rp: null, draft: null };
    this._data = null;
    this._history = null;
    this._settings = null;
    this._draft = null;
    this._codes = null;
    this._error = null;
    this._views = {};
    this._root.addEventListener("click", (e) => {
      if (this._dragMoved) { this._dragMoved = false; e.preventDefault(); return; } // a drag is not a tap
      const sb = e.target.closest(".sb");
      if (sb) { if (e.detail === 0) this._stepBy(sb, Number(sb.dataset.sb)); return; }
      this._click(e);
    });
    // On a computer an (i) opens while the mouse rests on it; a tap still pins it open.
    this._root.addEventListener("pointerover", (e) => {
      if (e.pointerType !== "mouse") return;
      const b = e.target.closest(".info");
      if (b && this._s.openInfo !== b.dataset.v) { this._hoverInfo = b.dataset.v; this._set({ openInfo: b.dataset.v }); }
    });
    this._root.addEventListener("pointerout", (e) => {
      if (e.pointerType !== "mouse" || !this._hoverInfo) return;
      const w = e.target.closest(".info-wrap");
      if (w && !w.contains(e.relatedTarget)) {
        if (this._s.openInfo === this._hoverInfo) this._set({ openInfo: null });
        this._hoverInfo = null;
      }
    });
    this._root.addEventListener("pointerdown", (e) => { if (e.target.closest(".sb")) this._holdStart(e); else this._chartDown(e); });
    for (const ev of ["pointerup", "pointercancel", "pointerleave"]) this._root.addEventListener(ev, () => this._holdStop());
    this._onHash = () => { const t = tabFromHash(); if (t && t !== this._s.tab) this._set({ tab: t }); };
    this._fieldErr = null;
    this._root.addEventListener("pointermove", (e) => this._chartMove(e));
    this._root.addEventListener("pointerup", (e) => this._chartUp(e));
    this._root.addEventListener("pointercancel", (e) => this._chartUp(e));
    this._root.addEventListener("wheel", (e) => this._chartWheel(e), { passive: false });
    this._root.addEventListener("dblclick", (e) => {
      const stack = e.target.closest("[data-chart]");
      if (stack) { delete this._views[stack.dataset.chart]; this._html = null; this._render(); }
    });
    this._root.addEventListener("input", (e) => this._input(e));
    this._root.addEventListener("change", (e) => this._input(e));
  }

  set hass(value) {
    const first = !this._hass;
    this._hass = value;
    if (first && this.isConnected) this._connect();
  }

  get hass() {
    return this._hass;
  }

  set narrow(_v) {}
  set route(_v) {}
  set panel(_v) {}

  connectedCallback() {
    installFonts();
    window.addEventListener("hashchange", this._onHash);
    if (this._hass) this._connect();
    this._render();
  }

  disconnectedCallback() {
    window.removeEventListener("hashchange", this._onHash);
    this._holdStop();
    if (this._unsub) this._unsub.then((u) => u()).catch(() => {});
    this._unsub = null;
  }

  async _connect() {
    if (this._unsub) return;
    this._unsub = this._hass.connection.subscribeMessage((data) => {
      this._data = data;
      if (this._error === LOST) this._error = null;
      if (!this._editing()) this._render();
    }, { type: "ebus_boiler/subscribe" });
    if (this._s.tab === "History") { this._loadHistory(); this._loadChart(); } // opened on #history
    try {
      this._codes = await this._hass.callWS({ type: "ebus_boiler/codes" });
      this._settings = await this._hass.callWS({ type: "ebus_boiler/settings/get" });
      if (this._s.tab === "Settings" && !this._draft) this._draft = JSON.parse(JSON.stringify(this._settings)); // opened on #settings
    } catch (err) {
      this._error = errText(err);
    }
    this._render();
  }

  _editing() {
    const a = this._root.activeElement;
    return a && (a.tagName === "INPUT" || a.tagName === "SELECT");
  }

  _set(patch) {
    Object.assign(this._s, patch);
    if (patch.tab && location.hash.slice(1).toLowerCase() !== patch.tab.toLowerCase()) {
      try { history.replaceState(history.state, "", location.pathname + location.search + "#" + patch.tab.toLowerCase()); } catch (_e) { /* an embedding that forbids it */ }
    }
    if (patch.period) { delete this._views.day; this._hchart = null; this._s.cross = null; }
    if (patch.tab === "History" || patch.period || patch.cmp) this._loadHistory();
    if (patch.tab === "History" || patch.period) this._loadChart();
    if (patch.tab === "Settings") this._draft = this._settings ? JSON.parse(JSON.stringify(this._settings)) : null;
    this._render();
  }

  async _loadHistory() {
    try {
      const p = this._period();
      const msg = { type: "ebus_boiler/history", start: p.start, end: p.end };
      const c = this._s.cmp;
      if (c.preset === "custom" || c.preset === "lastyear") {
        const [cs, ce] = this._cmpRange(c);
        Object.assign(msg, { compare: "custom", compare_start: cs, compare_end: ce });
      } else if (c.preset !== "default") msg.compare = c.preset;
      this._history = await this._hass.callWS(msg);
    } catch (err) {
      this._error = errText(err);
    }
    this._render();
  }

  async _loadChart() {
    const p = this._period();
    const want = p.start + "/" + p.end;
    this._chartFor = want;
    try {
      const res = await this._hass.callWS({ type: "ebus_boiler/chart", start: p.start, end: p.end });
      if (this._chartFor === want) this._hchart = res; // a slower answer for an older period is dropped
    } catch (err) {
      if (this._chartFor === want) this._hchart = { error: errText(err) };
    }
    this._render();
  }

  async _ws(msg) {
    try {
      this._error = null;
      return await this._hass.callWS(msg);
    } catch (err) {
      this._error = errText(err);
      this._render();
      return null;
    }
  }

  // ---- chart gestures: drag to move, pinch / Ctrl+scroll to zoom ----------

  _viewOf(stack) {
    const key = stack.dataset.chart;
    const view = this._views[key] || (this._views[key] = { span: Number(stack.dataset.full), off: 0 });
    view.max = Number(stack.dataset.max) || 1440;
    view.min = Number(stack.dataset.min) || 30;
    return view;
  }

  _clampView(view) {
    const max = view.max || 1440, min = Math.min(view.min || 30, max);
    view.span = Math.min(Math.max(view.span, min), max);
    view.off = Math.min(Math.max(view.off, 0), max - view.span);
  }

  _chartDown(e) {
    const stack = e.target.closest("[data-chart]");
    if (!stack) return;
    if (!this._gesture || this._gesture.stack.dataset.chart !== stack.dataset.chart) {
      this._gesture = { key: stack.dataset.chart, stack, pointers: new Map() };
    }
    const g = this._gesture;
    g.pointers.set(e.pointerId, { x: e.clientX, x0: e.clientX });
    const view = this._viewOf(stack);
    g.start = { span: view.span, off: view.off, width: stack.getBoundingClientRect().width || 1 };
    for (const p of g.pointers.values()) p.x0 = p.x;
    if (g.pointers.size === 2) {
      const [p, q] = [...g.pointers.values()];
      g.pinch0 = Math.abs(p.x - q.x) || 1;
    }
    this._dragMoved = false;
  }

  _chartMove(e) {
    const g = this._gesture;
    if (!g || !g.pointers.has(e.pointerId)) return;
    g.pointers.get(e.pointerId).x = e.clientX;
    const stack = this._root.querySelector(`[data-chart="${g.key}"]`) || g.stack;
    const view = this._viewOf(stack);
    if (g.pointers.size === 1) {
      const dx = e.clientX - g.pointers.get(e.pointerId).x0;
      if (Math.abs(dx) < 6 && !this._dragMoved) return;
      this._dragMoved = true;
      stack.classList.add("dragging");
      view.span = g.start.span;
      view.off = g.start.off + (dx / g.start.width) * g.start.span; // drag right = back in time
    } else if (g.pointers.size === 2 && g.pinch0) {
      const [p, q] = [...g.pointers.values()];
      this._dragMoved = true;
      view.span = g.start.span * (g.pinch0 / (Math.abs(p.x - q.x) || 1));
    }
    this._clampView(view);
    this._frame ||= requestAnimationFrame(() => { this._frame = null; this._render(); });
  }

  _chartUp(e) {
    const g = this._gesture;
    if (!g) return;
    g.pointers.delete(e.pointerId);
    if (!g.pointers.size) {
      this._root.querySelector(`[data-chart="${g.key}"]`)?.classList.remove("dragging");
      this._gesture = null;
    }
  }

  _chartWheel(e) {
    const stack = e.target.closest("[data-chart]");
    if (!stack || !(e.ctrlKey || e.metaKey)) return; // plain scrolling keeps scrolling the page
    e.preventDefault();
    const view = this._viewOf(stack);
    view.span *= e.deltaY > 0 ? 1.15 : 1 / 1.15;
    this._clampView(view);
    this._render();
  }

  // ---- events ---------------------------------------------------------

  _click(e) {
    const el = e.target.closest("[data-act]");
    if (!el) return;
    const act = el.dataset.act;
    const v = el.dataset.v;
    if (act === "tab") this._set({ tab: v, openInfo: null });
    else if (act === "info") {
      // A tap on an (i) the mouse already opened keeps it open.
      if (this._hoverInfo === v) { this._hoverInfo = null; this._render(); }
      else this._set({ openInfo: this._s.openInfo === v ? null : v });
    }
    else if (act === "close") this._set({ openInfo: null });
    else if (act === "series") {
      const h = this._s.hidden;
      h.has(v) ? h.delete(v) : h.add(v);
      this._render();
    } else if (act === "now-range") { delete this._views.now; this._set({ nowRange: v, cross: null }); }
    else if (act === "chart-reset") { delete this._views[v]; this._set({ cross: null }); }
    else if (act === "chart-nav") {
      const [how, key] = v.split(":");
      const stack = this._root.querySelector(`[data-chart="${key}"]`);
      if (!stack) return;
      const view = this._viewOf(stack);
      if (how === "in") view.span /= 2;
      else if (how === "out") view.span *= 2;
      else if (how === "back") view.off += view.span / 2;
      else if (how === "fwd") view.off -= view.span / 2;
      this._clampView(view);
      this._render();
    }
    else if (act === "cross") this._set({ cross: this._s.cross === Number(v) ? null : Number(v) });
    else if (act === "link") this._ws({ type: "ebus_boiler/link", domain: v });
    else if (act === "unlink") this._ws({ type: "ebus_boiler/unlink", domain: v });
    else if (act === "rp-open") this._openPicker(v);
    else if (act === "rp-close") this._set({ rp: null, draft: null });
    else if (act === "rp-preset") this._pickPreset(v);
    else if (act === "rp-day") this._pickDay(v);
    else if (act === "rp-month" && this._s.draft) { this._s.draft.month = addMonths(this._s.draft.month, Number(v)); this._render(); }
    else if (act === "rp-apply") this._applyPicker();
    else if (act === "period-step") this._stepPeriod(Number(v));
    else if (act === "ref") this._set({ ref: v });
    else if (act === "all-log") this._set({ allLog: !this._s.allLog });
    else if (act === "control") { this._s.confirmOff = false; this._ws({ type: "ebus_boiler/control", enabled: v === "on" }).then(() => this._render()); }
    else if (act === "control-ask-off") this._set({ confirmOff: true });
    else if (act === "control-keep") this._set({ confirmOff: false });
    else if (act === "idle" && this._draft) { this._draft.space_off_when_idle = v === "true"; this._render(); }
    else if (act === "flowmode" && this._draft) { this._draft.flow_mode = v; this._render(); }
    else if (act === "draft-toggle" && this._draft) { const [a, b] = v.split("."); this._draft[a][b] = !this._draft[a][b]; this._render(); }
    else if (act === "restart" && this._draft) { this._draft.restart = v; this._render(); }
    else if (act === "revert") { this._root.activeElement?.blur(); this._draft = JSON.parse(JSON.stringify(this._settings)); this._error = null; this._fieldErr = null; this._render(); }
    else if (act === "goto-err") this._gotoErr();
    else if (act === "save") this._save();
  }

  _input(e) {
    const el = e.target;
    if (!this._draft || !el.dataset.field) return;
    const [a, b] = el.dataset.field.split(".");
    const value = el.type === "checkbox" ? el.checked : parseNum(el.value) ?? el.value;
    if (b) this._draft[a][b] = value; else this._draft[a] = value;
    if (this._fieldErr && this._fieldErr.field === el.dataset.field) { this._fieldErr = null; this._render(); return; }
    if (el.type === "checkbox" || e.type === "change") this._render();
    else this._refreshSaveBar();
  }

  async _save() {
    const bad = this._checkLimits();
    if (bad) { this._fieldErr = bad; this._render(); requestAnimationFrame(() => this._gotoErr()); return; }
    try {
      this._error = null;
      const saved = await this._hass.callWS({ type: "ebus_boiler/settings/save", settings: this._draft, base: this._settings });
      this._settings = saved;
      this._draft = JSON.parse(JSON.stringify(saved));
      this._fieldErr = null;
      this._savedAt = Date.now();
      setTimeout(() => this._render(), 3100);
      this._render();
    } catch (err) {
      this._refused(err);
    }
  }


  // ---- settings kit: save bar, steppers, field errors, tab in the address ----------------------

  _dirty() {
    return this._draft && this._settings ? countDiff(this._draft, this._settings) : 0;
  }

  _saveBar() {
    const n = this._dirty();
    const fe = this._fieldErr;
    const saved = this._savedAt && Date.now() - this._savedAt < 3000 && !n;
    const state = fe ? `<button type="button" class="save-state bad" id="save-state" data-act="goto-err">1 problem — ${esc(fe.msg)}</button>`
      : `<span class="save-state${n ? " dirty" : saved ? " ok" : ""}" id="save-state">${n ? `${n} unsaved change${n === 1 ? "" : "s"}` : saved ? "✓ Saved" : "No unsaved changes"}</span>`;
    const off = n ? "" : " disabled";
    return `${state}<button class="btn quiet" id="revert-btn" data-act="revert"${off}>Revert</button><button class="btn primary" id="save-btn" data-act="save"${off}>Save</button>`;
  }

  _refreshSaveBar() {
    // While typing: patch the count and the buttons only, so the focused field is left alone.
    const st = this._root.getElementById("save-state");
    if (!st || this._fieldErr) return;
    const n = this._dirty();
    st.textContent = n ? `${n} unsaved change${n === 1 ? "" : "s"}` : "No unsaved changes";
    st.className = "save-state" + (n ? " dirty" : "");
    for (const id of ["revert-btn", "save-btn"]) { const b = this._root.getElementById(id); if (b) b.disabled = !n; }
  }

  _fieldErrFor(field) {
    return this._fieldErr && this._fieldErr.field === field ? this._fieldErr.msg : "";
  }

  _gotoErr() {
    const fe = this._fieldErr;
    if (!fe) return;
    const el = this._root.querySelector(`[data-field="${CSS.escape(fe.field)}"]`);
    (el?.closest(".field, .row, td, div") || this._root.querySelector(".notice.error"))?.scrollIntoView({ block: "center", behavior: "smooth" });
    if (el) setTimeout(() => el.focus({ preventScroll: true }), 300);
  }

  _checkLimits() {
    // The page knows each field's limits; refuse before asking the server, at the field.
    for (const el of this._root.querySelectorAll("input[data-field]")) {
      const raw = el.value.trim();
      if (raw === "" && el.dataset.nullable) continue;
      const v = parseNum(raw) ?? NaN, min = el.getAttribute("min"), max = el.getAttribute("max");
      const label = el.getAttribute("aria-label") || "This value";
      if (raw === "" || !Number.isFinite(v)) {
        if (el.getAttribute("inputmode") === "decimal" || el.type === "number") return { field: el.dataset.field, msg: `${label}: enter a number` };
        continue;
      }
      if ((min !== null && v < Number(min)) || (max !== null && v > Number(max))) {
        return { field: el.dataset.field, msg: `${label}: ${min !== null && max !== null ? `${min}–${max}` : min !== null ? `at least ${min}` : `at most ${max}`}` };
      }
    }
    return null;
  }

  _refused(err) {
    const code = errCode(err);
    if (code.startsWith("invalid:")) {
      this._fieldErr = { field: code.slice(8), msg: errText(err) };
      this._error = null;
      this._openFieldFor?.(this._fieldErr.field);
    } else {
      this._error = errText(err);
    }
    this._render();
    requestAnimationFrame(() => this._gotoErr());
  }

  _stepBy(btn, dir) {
    const input = btn.parentElement.querySelector("input");
    if (!input || input.disabled) return;
    const step = Number(input.getAttribute("step")) || 1;
    const min = input.getAttribute("min"), max = input.getAttribute("max");
    const cur = input.value.trim() === "" ? (min !== null ? Number(min) : 0) : parseNum(input.value);
    if (cur == null) return;
    const dec = (String(step).split(".")[1] || "").length;
    let v = Math.round((cur + dir * step) / step) * step;
    if (min !== null) v = Math.max(v, Number(min));
    if (max !== null) v = Math.min(v, Number(max));
    input.value = v.toFixed(dec);
    this._input({ target: input, type: "change" });
  }

  _holdStart(e) {
    const btn = e.target.closest(".sb");
    if (!btn || btn.disabled) return;
    e.preventDefault();
    const dir = Number(btn.dataset.sb);
    this._holdStop();
    this._stepBy(btn, dir);
    this._hold = setTimeout(() => { this._hold = setInterval(() => {
      const again = this._root.contains(btn) ? btn : null;
      if (!again || again.disabled) return this._holdStop();
      this._stepBy(again, dir);
    }, 90); }, 450);
  }

  _holdStop() {
    if (this._hold) { clearTimeout(this._hold); clearInterval(this._hold); this._hold = null; }
  }

  // ---- shared pieces --------------------------------------------------

  _info(id, label, explain, right = false) {
    const open = this._s.openInfo === id;
    return `<span class="info-wrap"><button class="info" data-act="info" data-v="${esc(id)}" aria-label="Explain ${esc(label)}">i</button>${
      open ? `${this._hoverInfo === id ? "" : `<div class="dd-scrim" data-act="close"></div>`}<div class="info-pop${right ? " r" : ""}" role="dialog"><b>${esc(label)}</b>${esc(explain).replaceAll("\n", "<br>")}</div>` : ""}</span>`;
  }

  _notLinked(text, domain) {
    return `<div class="notlinked"><div class="spacer">${esc(text)}</div><button class="btn sm" data-act="link" data-v="${domain}">Link</button></div>`;
  }

  _linked(domain) {
    return (this._data?.control?.linked || []).includes(domain);
  }

  // ---- render ---------------------------------------------------------

  _render() {
    const tab = this._s.tab;
    const body = !this._data && !this._error
      ? `<main><div class="empty">Connecting to the boiler…</div></main>`
      : tab === "Now" ? this._now() : tab === "History" ? this._historyTab() : this._settingsTab();
    const html = `<style>${STYLES}</style><div class="bp">${this._appbar()}${this._tabs()}${
      this._error ? `<div class="notice error" role="alert">${esc(this._error)}</div>` : ""}${body}</div>`;
    if (html === this._html) return;
    this._html = html;
    if (!this._root.firstChild) {
      this._root.innerHTML = html;
    } else {
      // Patch in place: only what changed is touched, so the page never jumps to
      // the top and no control is swapped under a finger mid-tap.
      const next = document.createElement("template");
      next.innerHTML = html;
      morphChildren(this._root, next.content);
    }
    this._placePopovers();
  }

  _placePopovers() {
    // An (i) bubble is nudged sideways until it sits wholly on the screen, 8 px from either edge.
    const vw = window.innerWidth || document.documentElement.clientWidth;
    for (const pop of this._root.querySelectorAll(".info-pop")) {
      pop.classList.remove("r");
      pop.style.transform = "";
      const box = pop.getBoundingClientRect();
      const shift = box.right > vw - 8 ? vw - 8 - box.right : 0;
      const left = box.left + shift;
      const fix = left < 8 ? shift + (8 - left) : shift;
      if (fix) pop.style.transform = `translateX(${Math.round(fix)}px)`;
    }
    for (const panel of this._root.querySelectorAll(".rpanel")) {
      panel.style.transform = "";
      if (getComputedStyle(panel).position === "fixed") continue; // the phone sheet is full width
      const over = panel.getBoundingClientRect().right - (vw - 16);
      if (over > 0) panel.style.transform = `translateX(-${Math.ceil(over)}px)`;
    }
  }

  _appbar() {
    const state = this._data?.control?.state || "own_settings";
    const [pill, cls] = CONTROL[state];
    const right = this._s.tab === "Settings"
      ? this._saveBar()
      : `<span class="small hide-sm">Protherm Jaguar Condens 18/24</span><span class="id" title="ebusd · bai">bai · 08</span>`;
    const explain = [state, ...Object.keys(CONTROL_EXPLAIN).filter((k) => k !== state)].map((k) => CONTROL_EXPLAIN[k]).join("\n\n");
    return `<div class="appbar"><span class="mark"></span><div class="appname">Boiler</div><span class="${cls}">${pill}</span>${this._info("control", "Control", explain)}<span class="spacer"></span>${right}</div>`;
  }

  _tabs() {
    return `<div class="tabs" role="tablist">${["Now", "History", "Settings"].map((t) =>
      `<button class="${t === this._s.tab ? "active" : ""}" role="tab" data-act="tab" data-v="${t}">${t}</button>`).join("")}</div>`;
  }

  // ---- Now ------------------------------------------------------------

  _now() {
    const d = this._data;
    const n = d.now;
    const c = d.control;
    const st = n.status;
    const sections = [];
    if (n.fault) {
      const f = n.fault;
      sections.push(`<section><div class="fault" role="alert"><div class="fhead"><span class="status critical">Fault</span>
        <span class="codeline"><span class="code">${esc(f.code)}</span>${this._info("fault", f.code + " · " + f.label, f.explain)}</span>
        <span class="read">${esc(f.label)}</span></div><div class="small">${esc(f.explain)}</div>
        <div class="frow"><span class="lbl">Who fixes it</span><span>${f.who === "you" ? "You" : "A technician"}</span></div>
        <div class="frow"><span class="lbl">First step</span><span>${esc(f.action)}</span></div>
        <div class="frow"><span class="lbl">Reset</span><span class="small">On the boiler: hold the power button for 3 s. It allows 5 resets in a row; if the fault returns after that, call a technician. Home Assistant cannot reset it.</span></div>
        </div></section>`);
    }
    sections.push(`<section><div class="sl">What the house is doing <span class="est">— read-only, from the heat requests and the status code</span></div>
      <div class="band"><div class="row tall"><div class="grow"><div>${esc(d.house.title)}</div><div class="sub">${esc(d.house.detail)}</div></div>
      <span class="${HOUSE_PILL[d.house.pill] || "status offline"}">${esc(d.house.pill)}</span></div></div></section>`);

    const asked = c.flow_sent ?? n.flow_target;
    const gap = asked != null && n.flow != null ? asked - n.flow : null;
    const pause = st?.code === "S.08" && n.anti_cycling_left;
    const hw = this._settings?.hot_water;
    const t = n.starts_today;
    const total = t.heating + t.hot_water + t.unclassified;
    sections.push(`<section><div class="sl">Boiler now</div><div class="grid g4">
      <div class="cell"><span class="lbl">State</span><span class="big codeline">${esc(st?.code || "—")}${st ? this._info("state", st.code + " · " + st.label, st.explain) : ""}</span><span class="small">${esc(st?.label || "No reading yet")}</span></div>
      <div class="cell"><span class="lbl">Flow</span><span class="big">${f1(n.flow)}<span class="unit">°C</span></span><span class="askrow">${asked != null ? `<span class="ask">Target ${Math.round(asked)} °C${this._settings?.flow_mode === "manual" ? " · manual" : ""}</span><span class="small">gap ${f1(gap)} °C</span>` : `<span class="ask none">No heat wanted</span>`}</span></div>
      <div class="cell"><span class="lbl">Return</span><span class="big">${f1(n.return)}<span class="unit">°C</span></span><span class="small">${n.flow != null && n.return != null ? `Δ ${f1(n.flow - n.return)} °C across the boiler` : ""}</span></div>
      <div class="cell"><span class="lbl">Burner</span><span class="big">${n.flame ? Math.round(n.modulation || 0) : 0}<span class="unit">%</span></span>
        <div class="meter"><div style="width:${n.flame ? Math.round(n.modulation || 0) : 0}%"></div></div><span class="small">${n.flame ? "Burning" : "Off"}</span>
        ${pause ? `<span class="small pause">Anti-cycling pause · ${Math.round(n.anti_cycling_left)} min left${this._info("pause", "d.67 · Anti-cycling time left", "Minutes until the burner may relight for heating. Hot water is not blocked by this pause.")}</span>` : ""}</div>
      <div class="cell"><span class="lbl">Pressure</span><span class="read">${n.pressure == null ? "—" : n.pressure.toFixed(1)}<span class="unit">bar</span></span><span class="small">${n.pressure != null && n.pressure < 0.8 ? "low · top up to 1.0–1.4" : "normal 1.0–2.0 bar"}</span></div>
      <div class="cell"><span class="lbl">Boiler pump</span><span class="big">${Math.round(n.pump || 0)}<span class="unit">%</span></span>
        <div class="meter"><div style="width:${Math.round(n.pump || 0)}%;background:var(--c-return)"></div></div><span class="small">${n.pump ? (n.pump_state === "overrun" ? "Running · overrun" : "Running") : "Off"}</span></div>
      <div class="cell"><span class="lbl">Hot water</span><span class="read">${hw ?? "—"}<span class="unit">°C</span></span><span class="small">target · set in Settings</span></div>
      <div class="cell"><span class="lbl">Today</span><span class="read">${total}<span class="unit">starts</span></span><span class="small">${t.heating} heating · ${t.hot_water} hot water${t.unclassified ? " · " + t.unclassified + " too short to classify" : ""}</span></div>
      </div></section>`);

    const u = d.ufh;
    const ufhCells = u ? `<div class="grid g4">
      <div class="cell"><span class="lbl">Manifold supply</span><span class="read">${f1(u.supply)}<span class="unit">°C</span></span><span class="small">after the mixing valve</span></div>
      <div class="cell"><span class="lbl">Manifold return</span><span class="read">${f1(u.return)}<span class="unit">°C</span></span><span class="small">${u.supply != null && u.return != null ? "Δ " + f1(u.supply - u.return) : ""}${u.heat_kw ? " · ≈ " + f1(u.heat_kw) + " kW" : ""}</span></div>
      <div class="cell"><span class="lbl">Manifold pump</span><span class="read">${u.pump == null ? "—" : u.pump ? "On" : "Off"}</span><span class="small">${u.pump == null ? "not controlled by Underfloor heating" : ""}</span></div>
      <div class="cell"><span class="lbl">Loops open</span><div class="loops">${u.loops.map((l) => {
        const open = l.state === "open" || l.state === "opening", id = "loop-" + l.n;
        const label = /^loop\s*\d+$/i.test(l.name) ? `Loop ${l.n}` : `Loop ${l.n} · ${l.name}`;
        const text = `${l.state[0].toUpperCase() + l.state.slice(1)}${l.rooms.length ? " · heats " + l.rooms.join(", ") : " · not assigned to a room yet"}. Set in Underfloor heating.`;
        return `<span class="info-wrap"><button class="lt${open ? " open" : ""}" data-act="info" data-v="${id}" aria-label="${esc(label)}">${l.n}</button>${
          this._s.openInfo === id ? `<div class="dd-scrim" data-act="close"></div><div class="info-pop" role="dialog"><b>${esc(label)}</b>${esc(text)}</div>` : ""}</span>`;
      }).join("")}</div><span class="small">${u.open} of ${u.loops.length}</span></div></div>` : "";
    sections.push(`<section><div class="sl">From Underfloor heating</div>${u
      ? ufhCells : this._notLinked("Link Underfloor heating to see the manifold temperatures, open loops and its pump here.", "underfloor_heating")}</section>`);

    const [, pillCls, title, detail] = CONTROL[c.state];
    const pill = CONTROL[c.state][0];
    const anyLinked = c.linked.length > 0;
    const w = d.who;
    const base = this._settings?.adaptive?.base ?? 40;
    const askHelp = `The temperature this room or module asks the boiler to heat the water to. Radiator rooms ask for the radiator flow from Settings (${base} °C), or more with adaptive flow when a room warms slowly. Floor loops ask for what Underfloor heating works out from the recorded floor water: the lowest temperature that still gives the warmest water after its mixing valve. A floor room asks for floor heat; the floor loops cover its temperature. The boiler sends the highest request, within the lowest and highest flow${this._settings?.flow_mode === "manual" ? ". In Manual, your flow temperature is sent instead" : ""}.`;
    const rowsHtml = (w?.rows || []).map((r, i) => {
      const pill = r.highest ? ["Highest", "status waiting"]
        : r.asking === false ? (r.state === "off" ? ["Off", "status offline dimpill"] : ["Not asking", "status offline dimpill"])
          : r.action === "heating" ? ["Heating", "status waiting"] : ["Asking", "status offline"];
      const target = r.state === "off" ? "off" : r.target != null ? "→ " + r.target + "°" : "";
      return `<div class="row rrow"><div class="name"><span class="ttl">${esc(r.name)}${r.source ? `<span class="small"> · ${esc(r.source)}</span>` : ""}</span>${r.note ? `<div class="small codeline" style="color:var(--accent-ink)">${esc(r.note)}${this._info("ask-" + i, "Asks for", askHelp)}</div>` : ""}</div>
        <div class="t">${r.temperature != null ? f1(r.temperature) + "°" : ""}</div><div class="small">${target}</div>
        <span class="${pill[1]}">${pill[0]}</span></div>`;
    }).join("");
    const requests = !anyLinked
      ? this._notLinked("Link Room Thermostat to let rooms ask for heat. Until then the flow temperature from Settings is sent.", "room_thermostat")
      : `<div class="band"><div class="row tall"><div class="grow"><div>${w?.flow ? "Sending " + esc(w.flow) : "Not sending"}</div><div class="sub">${esc(w?.why || "")}</div></div></div>${rowsHtml}</div>`;
    sections.push(`<div class="split"><section><div class="sl">Control</div><div class="band">
      <div class="row tall"><div class="grow"><div>${esc(title)}</div><div class="sub">${esc(detail)}</div></div><span class="${pillCls}">${pill}</span></div>
      <div class="row"><div class="grow small">Last command</div><div class="val">${ago(c.last_sent_at)}</div></div>
      <div class="row"><div class="grow small">After a power cut or restart</div><div class="val">${RESTART_TEXT[c.restart] || c.restart}</div></div>
      <div class="row"><div class="grow small">Heating</div><div class="val">${c.heating_allowed ? "allowed" : "not allowed"}</div></div>
      <div class="row"><div class="grow small">Flow sent</div><div class="val">${c.space_heating_off ? "space heating off" : c.flow_sent != null ? c.flow_sent + " °C" : "—"}</div></div>
      <div class="row"><div class="grow small">Flow delivered</div><div class="val">${n.flow != null ? f1(n.flow) + " °C" + (gap != null ? " · gap " + f1(gap) : "") : "—"}</div></div>
      </div></section><section><div class="sl">Who wants heat <span class="est">— ${esc(d.who?.summary || "")}</span></div>${requests}</section></div>`);

    if (d.diagnostics.length) {
      sections.push(`<section><div class="sl">Diagnostics <span class="est">· each is also a problem sensor in Home Assistant</span></div><div class="band">${d.diagnostics.map((p) =>
        `<div class="row tall"><span class="${SEV[p.severity][0]}">${SEV[p.severity][1]}</span><div class="grow"><div>${esc(p.title)}</div><div class="sub">${esc(p.detail)}</div></div></div>`).join("")}</div></section>`);
    }

    sections.push(`<section><div class="sl">Last ${this._s.nowRange === "6h" ? "6" : "24"} hours</div><div class="band">${this._chart(d.chart, d.log, this._s.nowRange === "6h" ? 360 : 1440, true, "now")}</div></section>`);

    return `<main>${sections.join("")}</main>`;
  }

  // ---- the chart (canvas "bchart", fed with real minutes) ---------------

  // opt: end (right edge of the whole chart, seconds), step (minutes per point),
  // max (the widest view, minutes), reset (label of the reset button).
  _chart(points, log, fullSpan, withRange, key, opt = {}) {
    const hidden = this._s.hidden;
    const step = opt.step || 1, maxSpan = opt.max || 1440, minSpan = Math.min(Math.max(30, 30 * step), maxSpan);
    const view = this._views[key] || { span: fullSpan, off: 0 };
    const span = Math.round(Math.min(Math.max(view.span, minSpan), maxSpan) / step) * step;
    const n = Math.max(1, Math.round(span / step)); // points across the window
    const now = (opt.end || Date.now() / 1000) - view.off * 60; // the right edge of the window
    const t0 = now - span * 60;
    const multiDay = maxSpan > 1440;
    const when = (t) => (multiDay ? new Date(t * 1000).toLocaleDateString([], { weekday: "short", day: "numeric" }) + " " : "") + hhmm(t);
    const A = { flow: [], ret: [], set: [], mod: [], stat: [], phase: [], fsup: [], fret: [] };
    for (const p of points || []) {
      const m = Math.ceil((p.t - t0) / (step * 60)) - 1;
      if (m < 0 || m >= n) continue;
      A.flow[m] = p.flow; A.ret[m] = p.ret; A.set[m] = p.set; A.stat[m] = p.status; A.fsup[m] = p.fsup; A.fret[m] = p.fret;
      const ph = BURNING[p.status] || null;
      A.phase[m] = ph; A.mod[m] = ph ? Math.round(p.mod || 0) : 0;
    }
    const hasFloor = A.fsup.some((v) => v != null) || A.fret.some((v) => v != null);
    const filled = A.stat.filter(Boolean).length;
    const atEarliest = view.off >= maxSpan - span - 0.5, atLatest = view.off <= 0.5;
    const nav = `<div class="seg zoom" role="group" aria-label="Move and zoom the chart">
      <button data-act="chart-nav" data-v="back:${key}" aria-label="Earlier" ${atEarliest ? "disabled" : ""}>‹</button>
      <button data-act="chart-nav" data-v="out:${key}" aria-label="Zoom out" ${span >= maxSpan ? "disabled" : ""}>−</button>
      <button data-act="chart-nav" data-v="in:${key}" aria-label="Zoom in" ${span <= minSpan ? "disabled" : ""}>+</button>
      <button data-act="chart-nav" data-v="fwd:${key}" aria-label="Later" ${atLatest ? "disabled" : ""}>›</button></div>`;
    const top = `<div class="bc-top"><span class="small">${filled ? (step === 1 ? this._summary(A, span) : `One point every ${step} min: a burn anywhere in it shows as a bar. Zoom in for the shape; the numbers above are exact.`) : opt.empty || "Collecting readings · the chart fills in as they arrive"}</span><div class="bc-ctl">${nav}${withRange
      ? `<div class="seg" role="group" aria-label="Chart range">${["6h", "24h"].map((g) => `<button class="${g === this._s.nowRange && !view.off && view.span === fullSpan ? "on" : ""}" data-act="now-range" data-v="${g}">${g === "6h" ? "6 h" : "24 h"}</button>`).join("")}</div>` : ""}</div></div>`;
    if (!filled) return `<div class="bc">${top}</div>`;

    const X = (m) => (m / n) * 1000;
    const scale = (lo, hi, H) => (v) => H - ((v - lo) / (hi - lo)) * H;
    const path = (arr, y) => {
      let d = "", pen = false;
      for (let m = 0; m < n; m++) {
        const v = arr[m];
        if (v == null) { pen = false; continue; }
        d += (pen ? "L" : "M") + X(m).toFixed(1) + " " + y(v).toFixed(1) + " ";
        pen = true;
      }
      return d.trim();
    };
    const [lo, hi] = tempRange(hasFloor && !hidden.has("floor") ? [A.flow, A.ret, A.set, A.fsup, A.fret] : [A.flow, A.ret, A.set]);
    const wStep = hi - lo <= 10 ? 2 : hi - lo <= 20 ? 4 : 5;
    const yw = scale(lo, hi, 140);
    const ticks = [];
    for (let v = Math.ceil(lo / wStep) * wStep; v <= hi; v += wStep) ticks.push({ v, y: yw(v) });
    const last = (arr) => { for (let m = n - 1; m >= 0; m--) if (arr[m] != null) return arr[m]; return null; };
    const lf = last(A.flow), lr = last(A.ret), ls = last(A.set);
    const labs = [];
    const top100 = (v) => (1 - (v - lo) / (hi - lo)) * 100;
    if (lf != null && !hidden.has("flow")) labs.push(["Flow " + f1(lf), "var(--c-flow)", top100(lf)]);
    if (ls != null && !hidden.has("set")) labs.push(["Set " + Math.round(ls), "var(--muted)", top100(ls)]);
    if (lr != null && !hidden.has("ret")) labs.push(["Return " + f1(lr), "var(--c-return)", top100(lr)]);
    labs.sort((a, b) => a[2] - b[2]);
    for (let i = 1; i < labs.length; i++) if (labs[i][2] - labs[i - 1][2] < 11) labs[i][2] = labs[i - 1][2] + 11;
    const vis = (k) => (hidden.has(k) ? "0" : "1");

    const bars = [], pauses = [];
    let rs = null, rk = null;
    for (let m = 0; m <= n; m++) {
      const k = m < n && A.phase[m] ? A.phase[m] + ":" + A.mod[m] : null;
      if (k !== rk) {
        if (rk) {
          const [pz, mo] = rk.split(":");
          const h = (Number(mo) / 100) * 56;
          bars.push(`<rect x="${X(rs).toFixed(1)}" y="${(56 - h).toFixed(1)}" width="${Math.max(X(m) - X(rs), 1.2).toFixed(1)}" height="${h.toFixed(1)}" fill="${pz === "h" ? "var(--c-flame)" : "var(--c-hw)"}"></rect>`);
        }
        rs = m; rk = k;
      }
    }
    let ps = null;
    for (let m = 0; m <= n; m++) {
      const inP = m < n && A.stat[m] === "S.08";
      if (inP && ps == null) ps = m;
      if (!inP && ps != null) { pauses.push(`<rect x="${X(ps).toFixed(1)}" y="0" width="${(X(m) - X(ps)).toFixed(1)}" height="56" fill="var(--muted)" fill-opacity=".22"></rect>`); ps = null; }
    }

    const N = 24;
    const mAt = (k) => Math.min(n - 1, Math.round(((k + 0.5) * n) / N));
    let cm = this._s.cross == null ? n - 1 : mAt(this._s.cross);
    while (cm > 0 && A.stat[cm] == null) cm--;
    const code = A.stat[cm];
    const cinfo = code && this._codes?.status?.[code];
    // The readout lists only what the legend shows.
    const vals = [
      ["flow", "Flow", f1(A.flow[cm]), "sw", "background:var(--c-flow)"],
      ["ret", "Return", f1(A.ret[cm]), "sw", "background:var(--c-return)"],
      ["set", "Set", A.set[cm] != null ? Math.round(A.set[cm]) : "—", "sw dash", ""],
      ["burner", "Burner", A.mod[cm] ? A.mod[cm] + " %" : "off", "sw box", A.phase[cm] === "w" ? "background:var(--c-hw)" : "background:var(--c-flame)"],
    ].filter(([id]) => !hidden.has(id)).map(([, ...rest]) => rest);
    if (hasFloor && !hidden.has("floor")) {
      vals.push(["Floor supply", f1(A.fsup[cm]), "sw", "background:var(--c-fsup)"], ["Floor return", f1(A.fret[cm]), "sw", "background:var(--c-fret)"]);
    }
    const tAt = (m) => t0 + (m + 1) * step * 60;
    const read = `<div class="bc-read" aria-live="polite"><span class="bc-t">${when(tAt(cm))}${this._s.cross == null && !opt.end ? " · latest" : ""}</span>
      <span class="codeline"><span class="code">${esc(code || "—")}</span>${cinfo ? this._info("rd", code + " · " + cinfo.label, cinfo.explain) : ""}</span>
      <span class="bc-lbl">${esc(cinfo?.label || "")}</span>${vals.map(([k, v, swc, sw]) => `<span class="bc-v"><i class="${swc}" style="${sw}"></i>${k} <b>${v}</b></span>`).join("")}</div>`;

    const ev = (log || []).filter((e) => e.t >= t0 && e.t <= now).map((e, i) => {
      const p = ((e.t - t0) / (span * 60)) * 100;
      const kind = e.source === "Underfloor" ? "loop" : "flow";
      const id = "ev-" + i;
      return `<span class="evw" style="left:${p.toFixed(2)}%"><button class="evm k-${kind}" data-act="info" data-v="${id}" aria-label="Explain ${esc(e.what)}"></button>${
        this._s.openInfo === id ? `<div class="dd-scrim" data-act="close"></div><div class="info-pop${p > 60 ? " r" : ""}" role="dialog"><b>${when(e.t)} · ${esc(e.what)}</b>${esc(e.why)}</div>` : ""}</span>`;
    }).join("");

    const xl = [];
    if (span <= 2880) {
      const every = span > 1440 ? 6 : span > 400 ? 3 : 1;
      const firstHour = Math.ceil(t0 / 3600) * 3600;
      let k = 0;
      for (let t = firstHour; t <= now; t += 3600) {
        const d = new Date(t * 1000), h = d.getHours();
        if (h % every) continue;
        const p = ((t - t0) / (span * 60)) * 100;
        const tr = p < 2 ? "translateX(0)" : p > 98 ? "translateX(-100%)" : "translateX(-50%)";
        // On a phone every other label is hidden, so they never run together.
        const alt = k++ % 2 ? " class=\"alt\"" : "";
        const label = h === 0 && multiDay ? d.toLocaleDateString([], { weekday: "short", day: "numeric" }) : `${String(h).padStart(2, "0")}:00`;
        xl.push(`<span${alt} style="left:${p.toFixed(2)}%;transform:${tr}">${label}</span>`);
      }
    } else {
      const days = span / 1440, every = days <= 10 ? 1 : days <= 20 ? 2 : days <= 45 ? 4 : 7;
      const d = new Date(t0 * 1000); d.setHours(24, 0, 0, 0);
      let k = 0;
      for (; d.getTime() / 1000 <= now; d.setDate(d.getDate() + 1)) {
        if (k++ % every) continue;
        const p = ((d.getTime() / 1000 - t0) / (span * 60)) * 100;
        const tr = p < 2 ? "translateX(0)" : p > 98 ? "translateX(-100%)" : "translateX(-50%)";
        const alt = (k - 1) / every % 2 ? " class=\"alt\"" : "";
        xl.push(`<span${alt} style="left:${p.toFixed(2)}%;transform:${tr}">${d.toLocaleDateString([], { weekday: "short", day: "numeric" })}</span>`);
      }
    }

    const chip = (k, label, swatch) => `<button class="lg${hidden.has(k) ? " off" : ""}" aria-pressed="${!hidden.has(k)}" data-act="series" data-v="${k}">${swatch}${label}</button>`;
    return `<div class="bc">${top}${read}
      <div class="bc-stack" data-chart="${key}" data-span="${span}" data-full="${fullSpan}" data-max="${maxSpan}" data-min="${minSpan}">
        <div class="bc-pt">Boiler water · °C</div>
        <div class="bc-p" style="height:140px">
          ${ticks.map((t) => `<div class="ylab" style="top:${((t.y / 140) * 100).toFixed(2)}%">${t.v}°</div>`).join("")}
          ${labs.map(([txt, col, tp]) => `<div class="bc-rl" style="top:${tp.toFixed(1)}%;color:${col}">${txt}</div>`).join("")}
          <svg viewBox="0 0 1000 140" preserveAspectRatio="none" aria-hidden="true">
            ${ticks.map((t) => `<line x1="0" x2="1000" y1="${t.y.toFixed(1)}" y2="${t.y.toFixed(1)}" stroke="var(--line)" stroke-width="1" vector-effect="non-scaling-stroke"></line>`).join("")}
            <path d="${path(A.set, yw)}" fill="none" stroke-opacity="${vis("set")}" stroke="var(--c-set)" stroke-width="1.25" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"></path>
            <path d="${path(A.ret, yw)}" fill="none" stroke-opacity="${vis("ret")}" stroke="var(--c-return)" stroke-width="1.75" stroke-linejoin="round" vector-effect="non-scaling-stroke"></path>
            <path d="${path(A.flow, yw)}" fill="none" stroke-opacity="${vis("flow")}" stroke="var(--c-flow)" stroke-width="1.75" stroke-linejoin="round" vector-effect="non-scaling-stroke"></path>
            ${hasFloor ? `<path d="${path(A.fsup, yw)}" fill="none" stroke-opacity="${vis("floor")}" stroke="var(--c-fsup)" stroke-width="1.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"></path>
            <path d="${path(A.fret, yw)}" fill="none" stroke-opacity="${vis("floor")}" stroke="var(--c-fret)" stroke-width="1.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"></path>` : ""}
          </svg>
        </div>
        ${hidden.has("burner") ? "" : `<div class="bc-pt">Burner · % of max power</div>
        <div class="bc-p" style="height:56px;margin-bottom:12px">
          <div class="ylab" style="top:0%">100</div><div class="ylab" style="top:50%">50</div><div class="ylab" style="top:100%">0</div>
          <div class="bc-rl" style="top:67%;color:var(--muted);font-weight:400">min ≈ 33 %</div>
          <svg viewBox="0 0 1000 56" preserveAspectRatio="none" aria-hidden="true"><rect x="0" y="0" width="1000" height="56" fill="var(--raised)"></rect>${pauses.join("")}${bars.join("")}
            <line x1="0" x2="1000" y1="37.5" y2="37.5" stroke="var(--ink)" stroke-width="1" stroke-dasharray="3 3" stroke-opacity=".7" vector-effect="non-scaling-stroke"></line></svg>
        </div>`}
        <div class="bc-x" style="left:calc(var(--gl) + (100% - var(--gl) - var(--gr)) * ${(cm / n).toFixed(4)})"></div>
        <div class="bc-snap">${Array.from({ length: N }, (_, k) => `<button data-act="cross" data-v="${k}" aria-label="Show values at ${when(tAt(mAt(k)))}"></button>`).join("")}</div>
      </div>
      ${hidden.has("events") ? "" : `<div class="bc-pt">Events · tap a marker</div><div class="bc-ev">${ev}</div>`}
      <div class="bc-xax">${xl.join("")}</div>
      </div>
      <div class="legend"><span class="small lg-hint">Show:</span>
        ${chip("flow", "Flow", '<i class="sw" style="background:var(--c-flow)"></i>')}
        ${chip("ret", "Return", '<i class="sw" style="background:var(--c-return)"></i>')}
        ${chip("set", "Setpoint sent", '<i class="sw dash"></i>')}
        ${hasFloor ? chip("floor", "Floor supply / return", '<i class="sw" style="background:var(--c-fsup)"></i><i class="sw" style="background:var(--c-fret)"></i>') : ""}
        ${chip("burner", "Burner: heating · hot water · pause", '<i class="sw box" style="background:var(--c-flame)"></i><i class="sw box" style="background:var(--c-hw)"></i><i class="sw box tint"></i>')}
        ${chip("events", "Events", '<i class="sw dia" style="background:var(--muted)"></i>')}
        <span class="charthint">${view.off || view.span !== fullSpan ? `<button class="btn sm quiet" data-act="chart-reset" data-v="${key}">${opt.reset || "Back to latest"}</button>` : "‹ › to move, − + to zoom · or drag the chart"}</span>
      </div>`;
  }

  _summary(A, span) {
    const runs = (p) => { const out = []; let s0 = null; for (let m = 0; m <= span; m++) { const on = m < span && A.phase[m] === p; if (on && s0 == null) s0 = m; if (!on && s0 != null) { out.push(m - s0); s0 = null; } } return out; };
    const hr = runs("h"), wr = runs("w");
    const med = (a) => { if (!a.length) return 0; const c = [...a].sort((x, y) => x - y); return c[Math.floor(c.length / 2)]; };
    let hMin = 0, atMin = 0;
    for (let m = 0; m < span; m++) if (A.phase[m] === "h") { hMin++; if (A.mod[m] <= 33) atMin++; }
    return `${hr.length} heating burns · ${wr.length} hot water · median heating burn ${med(hr)} min · duty ${Math.round((hMin / span) * 100)} % · at minimum ${hMin ? Math.round((atMin / hMin) * 100) : 0} %`;
  }

  // ---- History and Settings (Tasks 13 and 14) ---------------------------

  // ---- History period picker -------------------------------------------

  _today() { return isoOf(new Date()); }

  _takeoverIso() {
    const t = this._history?.takeover_at;
    return t ? isoOf(new Date(t * 1000)) : null;
  }

  _period() {
    if (!this._s.period) this._s.period = { preset: "last7", ...this._rangeOf("last7") };
    return this._s.period;
  }

  _rangeOf(key) {
    const t = this._today(), tk = this._takeoverIso();
    return {
      today: { start: t, end: t },
      yesterday: { start: addDays(t, -1), end: addDays(t, -1) },
      last7: { start: addDays(t, -6), end: t },
      last30: { start: addDays(t, -29), end: t },
      month: { start: t.slice(0, 8) + "01", end: t },
      lastmonth: { start: addMonths(t, -1), end: monthEnd(addMonths(t, -1)) },
      since: tk ? { start: tk, end: t } : null,
    }[key] || null;
  }

  _cmpRange(c, period = this._period()) {
    const n = daysIn(period.start, period.end);
    const tk = this._takeoverIso();
    const yr = (iso) => { const d = dOf(iso); d.setFullYear(d.getFullYear() - 1); return isoOf(d); };
    if (c.preset === "previous") return [addDays(period.start, -n), addDays(period.start, -1)];
    if (c.preset === "before_module") return tk ? ["2026-10-17", addDays(tk, -1)] : null;
    if (c.preset === "lastyear") return [yr(period.start), yr(period.end)];
    if (c.preset === "custom") return c.start ? [c.start, c.end] : null;
    if (c.preset === "default" && this._history?.base_range) return this._history.base_range;
    return null;
  }

  _cmpPreset() {
    const c = this._s.cmp.preset;
    return c === "default" ? (this._history?.compare || "before_module") : c;
  }

  _openPicker(which) {
    if (this._s.rp === which) { this._set({ rp: null, draft: null }); return; }
    const t = this._today();
    let draft;
    if (which === "range") {
      const p = this._period();
      draft = { preset: p.preset, start: p.start, end: p.end, half: false };
    } else {
      const preset = this._cmpPreset();
      const r = this._cmpRange({ ...this._s.cmp, preset });
      draft = { preset, start: r ? r[0] : null, end: r ? r[1] : null, half: false };
    }
    draft.month = (draft.end || t).slice(0, 8) + "01";
    this._set({ rp: which, draft, openInfo: null });
  }

  _pickPreset(key) {
    const d = this._s.draft;
    if (!d) return;
    d.preset = key; d.half = false;
    const r = this._s.rp === "range" ? this._rangeOf(key)
      : (() => { const x = this._cmpRange({ preset: key, start: d.start, end: d.end }); return x ? { start: x[0], end: x[1] } : null; })();
    if (r) { d.start = r.start; d.end = r.end; d.month = r.end.slice(0, 8) + "01"; }
    if (key === "none") { d.start = d.end = null; }
    this._render();
  }

  _pickDay(iso) {
    const d = this._s.draft;
    if (!d) return;
    if (d.half && d.start) { d.end = maxIso(d.start, iso); d.start = minIso(d.start, iso); d.half = false; }
    else { d.start = d.end = iso; d.half = true; }
    d.preset = "custom";
    this._render();
  }

  _applyPicker() {
    const d = this._s.draft;
    if (!d) return;
    if (this._s.rp === "range") {
      if (!d.start) return;
      this._set({ rp: null, draft: null, period: { preset: d.preset, start: d.start, end: d.end } });
    } else {
      if (d.preset === "custom" && !d.start) return;
      this._set({ rp: null, draft: null, cmp: { preset: d.preset, start: d.start, end: d.end } });
    }
  }

  _stepPeriod(dir) {
    const p = this._period(), t = this._today();
    let start, end;
    if (p.start.endsWith("-01") && (p.end === monthEnd(p.start) || (p.preset === "month"))) {
      start = addMonths(p.start, dir);
      end = minIso(monthEnd(start), t);
    } else {
      const n = daysIn(p.start, p.end);
      start = addDays(p.start, dir * n);
      end = addDays(p.end, dir * n);
    }
    if (start > t) return;
    end = minIso(end, t);
    const preset = Object.keys({ today: 1, yesterday: 1, last7: 1, last30: 1, month: 1, lastmonth: 1, since: 1 })
      .find((k) => { const r = this._rangeOf(k); return r && r.start === start && r.end === end; }) || "custom";
    this._set({ period: { preset, start, end } });
  }

  _periodLabel(p) {
    const names = { today: "Today", yesterday: "Yesterday" };
    if (names[p.preset]) return names[p.preset];
    if (p.preset === "month") return monthName(p.start);
    if (p.preset === "since") return `Since ${dayMon(p.start)}`;
    return fmtRange(p.start, p.end);
  }

  _cmpLabel() {
    const c = this._cmpPreset();
    if (c === "custom") { const r = this._cmpRange(this._s.cmp); return r ? fmtRange(...r) : "Custom range"; }
    return { previous: "Previous period", before_module: "Before this module ≈", lastyear: "Same period last year", none: "Nothing" }[c] || "Previous period";
  }

  _pickerBar() {
    const p = this._period(), t = this._today(), s = this._s, rp = s.rp;
    const bar = `<div class="toolbar pbar">
      <div class="pgroup"><button class="btn sm pnav" data-act="period-step" data-v="-1" aria-label="Previous period">‹</button>
        <button class="dd-btn pbtn" data-act="rp-open" data-v="range" aria-haspopup="dialog" aria-expanded="${rp === "range"}">${esc(this._periodLabel(p))}</button>
        <button class="btn sm pnav" data-act="period-step" data-v="1" aria-label="Next period" ${p.end >= t ? "disabled" : ""}>›</button>${rp === "range" ? this._pickerPanel() : ""}</div>
      <span class="small">vs</span>
      <div class="pgroup"><button class="dd-btn pbtn" data-act="rp-open" data-v="cmp" aria-haspopup="dialog" aria-expanded="${rp === "cmp"}">${esc(this._cmpLabel())}</button>${rp === "cmp" ? this._pickerPanel() : ""}</div></div>`;
    return bar;
  }

  _pickerPanel() {
    const s = this._s, d = s.draft, cmp = s.rp === "cmp", t = this._today();
    const first = this._history?.first_day || null, tk = this._takeoverIso();
    const p = this._period();
    let presets;
    if (cmp) {
      const prev = this._cmpRange({ preset: "previous" }), ly = this._cmpRange({ preset: "lastyear" });
      const lyOk = first && ly && first <= ly[0];
      presets = [
        ["previous", "Previous period", `${fmtRange(...prev)} · same length`],
        ["before_module", "Before this module", tk ? `${fmtRange("2026-10-17", addDays(tk, -1))} · estimated` : "this module has not taken over yet", !tk],
        ["lastyear", "Same period last year", lyOk ? fmtRange(...ly) : "not enough data yet", !lyOk],
        ["custom", "Custom range", "pick on the calendar"],
        ["none", "Nothing", "this period only"],
      ];
    } else {
      presets = ["today", "yesterday", "last7", "last30", "month", "lastmonth", "since"].map((k) => {
        const r = this._rangeOf(k);
        const label = { today: "Today", yesterday: "Yesterday", last7: "Last 7 days", last30: "Last 30 days", month: "This month", lastmonth: "Last month", since: "Since this module" }[k];
        const meta = !r ? "this module has not taken over yet" : k === "since" ? `from ${dayMon(r.start)}` : k === "lastmonth" ? monthName(r.start) : fmtRange(r.start, r.end);
        return [k, label, meta, !r];
      });
      presets.push(["custom", "Custom range", "pick on the calendar"]);
    }
    const title = cmp ? "Compare with" : "Show";
    const presetHtml = presets.map(([k, label, meta, dis]) =>
      `<button class="${d.preset === k ? "on" : ""}" data-act="rp-preset" data-v="${k}" ${dis ? "disabled" : ""}><span>${esc(label)}</span><span class="meta">${esc(meta)}</span></button>`).join("");

    const firstMonth = first ? first.slice(0, 8) + "01" : null;
    const thisMonth = t.slice(0, 8) + "01";
    const month = (m, cls, navPrev, navNext) => {
      const offset = (dOf(m).getDay() + 6) % 7, last = monthEnd(m);
      const cells = [];
      for (let i = 0; i < offset; i++) cells.push(`<span class="blank"></span>`);
      for (let iso = m; iso <= last; iso = addDays(iso, 1)) {
        const off = iso > t || (first && iso < first);
        let mark = "";
        if (!off && d.start && iso >= d.start && iso <= d.end) mark = iso === d.start || iso === d.end ? "end" : "in";
        cells.push(`<button class="${mark}${iso === t ? " today" : ""}" data-act="rp-day" data-v="${iso}" aria-label="${esc(dayMon(iso))}" ${off ? "disabled" : ""}>${dOf(iso).getDate()}</button>`);
      }
      const back = `<button data-act="rp-month" data-v="-1" aria-label="Earlier month" ${!navPrev ? "disabled" : ""}>‹</button>`;
      const fwd = `<button data-act="rp-month" data-v="1" aria-label="Later month" ${!navNext ? "disabled" : ""}>›</button>`;
      return `<div class="rmonth${cls}"><div class="rmh">${back}<span>${esc(monthName(m, true))}</span>${fwd}</div><div class="rgrid">${
        ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((w) => `<span class="dow">${w}</span>`).join("")}${cells.join("")}</div></div>`;
    };
    // Two months, ending at the one in view; on a phone only the later one shows.
    const later = minIso(d.month, thisMonth), earlier = addMonths(later, -1);
    const canBack = (m) => !firstMonth || addMonths(m, -1) >= firstMonth;
    const months = month(earlier, " first", canBack(earlier), false) + month(later, " second", canBack(later) || canBack(earlier), later < thisMonth);

    let sel;
    if (!d.start) sel = cmp ? "No comparison" : "Tap a day";
    else if (d.half) sel = `${dayMon(d.start)} · tap another day for a range`;
    else {
      const n = daysIn(d.start, d.end);
      const how = !cmp ? "" : d.preset === "before_module" ? ", estimated from once-a-minute readings"
        : tk && d.start < tk ? (d.end < tk ? ", estimated" : ", partly estimated") : ", measured by this module";
      sel = `${fmtRange(d.start, d.end)} · ${n} ${n === 1 ? "day" : "days"}${how}`;
    }
    if (cmp && d.preset === "none") sel = "No comparison";
    return `<div class="dd-scrim" data-act="rp-close"></div><div class="rpanel${cmp ? " cmp" : ""}" role="dialog" aria-label="${title}">
      <div class="rpresets"><div class="rptitle">${title}</div>${presetHtml}</div>
      <div class="rcals"><div class="rmonths">${months}</div>
        <div class="rfoot"><span class="small">${esc(sel)}</span><button class="btn sm quiet" data-act="rp-close">Cancel</button><button class="btn sm primary" data-act="rp-apply">Apply</button></div></div></div>`;
  }

  _historyTab() {
    const h = this._history;
    const toolbar = this._pickerBar();
    if (!h) return `<main>${toolbar}<div class="empty">Loading history…</div></main>`;
    const tkIso = h.takeover_at ? new Date(h.takeover_at * 1000).toISOString().slice(0, 10) : null;
    const period = fmtRange(h.range[0], h.range[1]);
    const br = h.base_range;
    const brText = br ? fmtRange(br[0], br[1]) : "";
    const cmpKind = this._s.cmp.preset === "lastyear" ? "lastyear" : h.compare;
    const cmpName = br ? ({ before_module: `before this module, ${brText} (≈)`, previous: `the previous period, ${brText}`, lastyear: `the same period last year, ${brText}` }[cmpKind] || brText) : null;
    const cmpNote = !br ? "No comparison: the numbers below are this period only."
      : cmpKind === "before_module"
        ? `Before this module = the boiler_test weeks, ${brText}, averaged per day. Estimated from once-a-minute readings, which miss short burns, so treat it as rough. Lighter bars below are estimated days.`
        : cmpKind === "previous" ? `Previous period = ${brText}, the same number of days just before this range, averaged per day.`
          : `Compared with ${brText}, averaged per day${h.base_approximate ? "; partly estimated from once-a-minute readings" : ""}.`;
    const k = h.kpis, b = h.base_kpis;
    const pct = (cur, was) => (cur == null || !was ? "" : `${cur >= was ? "+" : "−"}${Math.abs(Math.round(((cur - was) / was) * 100))} %`);
    const KPI = [
      ["heating_starts_per_day", "Heating starts / day", (v) => v.toFixed(0), "", true],
      ["median_heating_burn", "Median heating burn", (v) => v.toFixed(1), "min", false],
      ["heating_duty", "Heating duty cycle", (v) => Math.round(v * 100), "%", null],
      ["median_pause", "Median pause", (v) => v.toFixed(0), "min", false],
      ["hot_water_starts_per_day", "Hot water starts / day", (v) => v.toFixed(0), "", null],
      ["burner_pct_while_burning", "Burner % while burning", (v) => v.toFixed(0), "%", null],
      ["at_minimum_share", "Burn time at minimum", (v) => Math.round(v * 100), "%", null],
    ];
    const minExplain = "This boiler cannot burn below about 6.6 kW (≈ 33 % of its 20 kW at floor temperatures). When the house needs less, it can only run in bursts: light at minimum, overshoot, stop, wait out the anti-cycling pause. A high share at minimum means the load is below what the boiler can turn down to.";
    const kpiInfo = { burner_pct_while_burning: ["Burner % while burning", "Average burner power while the flame is on. " + minExplain], at_minimum_share: ["Burn time at minimum", "Share of heating burn time spent at the lowest power. " + minExplain] };
    const cells = KPI.map(([key, label, fmt, unit, lowerBetter]) => {
      const v = k[key], w = b ? b[key] : null;
      const cls = lowerBetter == null || v == null || w == null ? "delta" : "delta " + ((v < w) === lowerBetter ? "good" : "bad");
      const inf = kpiInfo[key] ? this._info("k-" + key, ...kpiInfo[key], key === "at_minimum_share") : "";
      return `<div class="cell"><span class="lbl codeline">${label}${inf}</span><span class="read">${v == null ? "—" : fmt(v)}<span class="unit">${unit}</span></span>${
        b ? `<span class="small">was ${w == null ? "—" : (h.base_approximate ? "≈ " : "") + fmt(w) + (unit ? " " + unit : "")} <span class="${cls}">${pct(v, w)}</span></span>` : ""}</div>`;
    }).join("") + `<div class="cell"><span class="lbl">Loops open · average</span><span class="read">—</span><span class="small">${
      this._linked("underfloor_heating") ? "from Underfloor heating" : "link Underfloor heating to see it"}</span></div>`;

    const days = h.starts_per_day;
    const baseDay = b ? (b.heating_starts_per_day || 0) + (b.hot_water_starts_per_day || 0) : 0;
    const maxS = Math.max(10, baseDay, ...days.map((d) => d.heating + d.hot_water + d.unclassified));
    const top = Math.ceil(maxS / 20) * 20;
    const bars = days.length ? `<div class="daysscroll" style="--n:${days.length}"><div class="chart"><div class="bars">${[top, top / 2, 0].map((v) => `<div class="ylab" style="top:${100 - (v / top) * 100}%">${v}</div>`).join("")}${days.map((d) => {
      const tot = d.heating + d.hot_water + d.unclassified;
      const cls = "day" + (d.approximate ? " est" : "") + (tkIso && d.date === tkIso ? " takeover" : "");
      return `<div class="${cls}"${tkIso && d.date === tkIso ? ' title="This module took over"' : ""}>${b ? `<div class="stack" style="height:${(baseDay / top) * 100}%" title="Before: ≈ ${Math.round(baseDay)} starts a day"><div style="flex:1;background:var(--c-base)"></div></div>` : ""}
        <div class="stack" style="height:${(tot / top) * 100}%" title="${tot} starts · ${d.heating} heating, ${d.hot_water} hot water${d.unclassified ? ", " + d.unclassified + " too short to classify" : ""}${d.approximate ? " · estimated from once-a-minute readings" : ""}">
        <div style="flex:${d.heating};background:var(--accent)"></div><div style="flex:${d.hot_water};background:var(--c-hw)"></div><div style="flex:${d.unclassified};background:var(--muted)"></div></div></div>`;
    }).join("")}</div><div class="days">${days.map((d) => `<div>${new Date(d.date + "T12:00").toLocaleDateString([], { weekday: "short", day: "numeric" })}</div>`).join("")}</div></div></div>
      <div class="legend"><span><i class="sw box" style="background:var(--accent)"></i>Heating</span><span><i class="sw box" style="background:var(--c-hw)"></i>Hot water</span><span><i class="sw box" style="background:var(--muted)"></i>Too short to classify</span>${
        b ? `<span><i class="sw box" style="background:var(--c-base)"></i>Comparison, per day</span>` : ""}<span><i class="sw box" style="background:var(--accent);opacity:.45"></i>Lighter: estimated days</span>${tkIso ? `<span><i class="sw" style="background:var(--accent-ink)"></i>Module took over</span>` : ""}</div>`
      : `<div class="empty">No days recorded in this range yet.</div>`;

    const BURNS = [["under_5", "Under 5 min"], ["5_15", "5–15 min"], ["over_15", "Over 15 min"]];
    const burns = BURNS.map(([key, label]) => {
      const cur = Math.round((h.burns[key] || 0) * 100), was = h.base_burns ? Math.round((h.base_burns[key] || 0) * 100) : null;
      return `<div class="hrow"><div class="small">${label}</div><div class="htrack"><div style="width:${cur}%;background:var(--accent)"></div>${
        was != null ? `<div style="width:${was}%;background:var(--c-base)"></div>` : ""}</div><div style="text-align:right">${cur} %${was != null ? `<div class="small">was ${was} %</div>` : ""}</div></div>`;
    }).join("");

    const log = [...h.log].reverse();
    const logRows = log.length ? log.slice(0, this._s.allLog ? log.length : 7).map((e) =>
      `<div class="row log"><span class="time">${hhmm(e.t)}</span><div class="grow"><div>${esc(e.what)}</div><div class="sub">${esc(e.why)}</div></div><span class="small src">${esc(e.source)}</span></div>`).join("")
      : `<div class="row"><div class="grow small">No decisions logged in this range.</div></div>`;
    const more = log.length > 7 ? `<div class="row"><div class="grow small">${this._s.allLog ? log.length : 7} of ${log.length} entries</div><button class="btn sm quiet" data-act="all-log">${this._s.allLog ? "Show fewer" : "Show all"}</button></div>` : "";

    const ctr = h.counters;
    const num = (v) => (v == null ? "—" : Math.round(v).toLocaleString());
    const counters = `<div class="row ctr"><span class="lbl">Counter</span><span class="lbl v">Total</span><span class="lbl v"></span></div>
      <div class="row ctr"><span class="nm">Ignitions${this._info("c-ign", "Ignitions", "Every burner start the boiler has counted since installation, heating and hot water together (ebusd: FanStarts).")}</span><span class="v">${num(ctr.ignitions)}</span><span class="v"></span></div>
      <div class="row ctr"><span class="nm">Burner fan hours${this._info("c-fan", "Burner fan hours", "Hours the burner fan has run since installation (ebusd: FanHours).")}</span><span class="v">${num(ctr.fan_hours)} h</span><span class="v"></span></div>
      <div class="row ctr"><span class="nm">Heating hours${this._info("c-hc", "Heating hours", "Burner hours in heating since installation (d.80; ebusd: HcHours).", true)}</span><span class="v">${num(ctr.heating_hours)} h</span><span class="v"></span></div>
      <div class="row tall"><div class="grow small">This boiler does not report hot water hours or starts sanely over eBUS, so only the totals above are shown.</div></div>`;

    const hc = this._hchart;
    const hcMax = hc && !hc.error ? Math.max(hc.step, Math.round((hc.end - hc.start) / 60 / hc.step) * hc.step) : 0;
    const tempChart = !hc ? `<div class="empty">Loading the chart…</div>`
      : hc.error ? `<div class="empty">The chart could not be loaded: ${esc(hc.error)}</div>`
        : this._chart(hc.points, h.log, hcMax, false, "day", { end: hc.end, step: hc.step, max: hcMax, reset: "Show whole period",
          empty: "No readings recorded for this period. Home Assistant keeps raw readings for its recorder's retention, about 10–30 days." });
    const takeover = h.takeover_at ? `<div class="small kpinote">This module took over on ${new Date(h.takeover_at * 1000).toLocaleDateString([], { day: "numeric", month: "short" })}.</div>` : "";
    return `<main>${toolbar}
      <div class="small cmpnote">${esc(cmpNote)}</div>
      <section><div class="sl">${period}${cmpName ? `<span class="est">vs ${cmpName}</span>` : ""}</div><div class="grid g4">${cells}</div>
        <div class="small kpinote">Heating burns only. Hot water burns (S.10–S.17) are counted separately, because every hot tap fires this combi boiler.</div>${takeover}</section>
      <section><div class="sl">Temperatures · ${esc(this._periodLabel(this._period()))}</div><div class="band">${tempChart}</div></section>
      <section><div class="sl">Burner starts per day <span class="est">— heating and hot water</span></div><div class="band">${bars}</div></section>
      <div class="split"><section><div class="sl">How long heating burns last</div><div class="band burns">${burns}<div class="small note">Heating burns under 5 minutes are short cycling: the burner lights, overshoots and stops. Fewer is better. Hot water burns are short by nature and are not shown here.</div></div></section>
        <section><div class="sl">Lifetime counters <span class="est">— read from the boiler</span></div><div class="band">${counters}</div></section></div>
      <section><div class="sl">Decision log <span class="est">— also written to the Home Assistant logbook</span></div><div class="band">${logRows}${more}</div></section>
      <section><div class="sl">Where the heat went <span class="est">≈ estimate · kWh per day</span></div>${
        this._linked("underfloor_heating") ? `<div class="empty">Collecting the floor's share…</div>` : this._notLinked("Link Underfloor heating to split the burner's output between the floor and the radiators.", "underfloor_heating")}</section>
      </main>`;
  }

  _settingsTab() {
    const d = this._draft;
    if (!d) return `<main><div class="empty">Loading settings…</div></main>`;
    const c = this._data?.control || { enabled: false, linked: [], state: "own_settings" };
    const field = (key, label, unit, hint, aria) => {
      const [a, b] = key.split(".");
      const value = b ? d[a][b] : d[a];
      const [step, min, max] = LIMITS[key] || [1, null, null];
      const input = `<input class="inp" type="text" inputmode="decimal" step="${step}"${min != null ? ` min="${min}"` : ""}${max != null ? ` max="${max}"` : ""} value="${esc(value)}" data-field="${key}" aria-label="${esc(aria || label)}">`;
      return `<div class="field"><span class="fl">${label}</span><div class="inpu">${stepperHtml(input, { min, max, value, err: this._fieldErrFor(key) })}<span class="small">${unit}</span>${ferrHtml(this._fieldErrFor(key))}</div>${hint ? `<span class="hint">${hint}</span>` : ""}</div>`;
    };
    const check = (key, on, aria) => `<button class="tog${on ? " on" : ""}" role="switch" aria-checked="${on}" aria-label="${esc(aria)}" data-act="draft-toggle" data-v="${key}"><span class="track"></span>${on ? "On" : "Off"}</button>`;
    const linkRow = (domain, name, sub) => {
      const linked = c.linked.includes(domain);
      return `<div class="row tall"><div class="grow"><div>${name}</div><div class="sub">${sub}</div></div>${linked
        ? `<span class="status online">Linked</span><button class="btn sm quiet" data-act="unlink" data-v="${domain}">Unlink</button>`
        : `<span class="status offline">Not linked</span><button class="btn sm" data-act="link" data-v="${domain}">Link</button>`}</div>`;
    };
    const DSET = [["d.02", "Anti-cycling pause, max"], ["d.01", "Pump overrun after heating"], ["d.71", "Max heating flow"], ["d.88", "Hot water start flow"], ["d.14", "Pump mode"], ["d.17", "Control on flow or return"]];
    const dset = DSET.map(([code, label]) => {
      const entry = this._codes?.diagnostic?.[code];
      return `<div class="row ref"><span class="code">${code}</span><div class="grow codeline">${label}${entry ? this._info("d-" + code, code + " · " + entry.label, entry.explain) : ""}</div><div class="val">—</div></div>`;
    }).join("");
    const REF = { status: ["Status", "What the boiler is doing. S.1x are hot water on this combi."], fault: ["Faults", "Faults stop the burner until reset."], diagnostic: ["Settings & counters", "Values the boiler reports; only read here."] };
    const PHASE = { idle: "Idle", heating: "Heating", hot_water: "Hot water", waiting: "Waiting", protection: "Protection", service: "Service" };
    const list = Object.entries(this._codes?.[this._s.ref] || {}).map(([code, e], i) => {
      const tag = this._s.ref === "status" ? [PHASE[e.phase] || "", "small tag"] : this._s.ref === "fault" ? [e.who === "you" ? "You" : "Technician", e.who === "you" ? "status sev waiting" : "status sev offline"] : ["", "small tag"];
      const explain = this._s.ref === "fault" ? e.explain + " First step: " + e.action : e.explain;
      return `<div class="row ref"><span class="code">${code}</span><div class="grow">${esc(e.label)}</div><span class="${tag[1]}">${tag[0]}</span>${this._info("ref-" + code, code + " · " + e.label, explain, true)}</div>`;
    }).join("");
    const adaptive = d.adaptive;
    return `<main>
      <section><div class="sl">Control</div><div class="band">
        <div class="row tall"><div class="grow"><div>Control the boiler from Home Assistant</div><div class="sub">On: Home Assistant sends the flow every 60 s. Off: the boiler runs on its own settings, within about 15 minutes. Takes effect at once; not part of Save.</div></div>
          <button class="tog${c.enabled ? " on" : ""}" role="switch" aria-checked="${c.enabled}" aria-label="Control the boiler from Home Assistant" data-act="${c.enabled ? "control-ask-off" : "control"}" data-v="on"><span class="track"></span>${c.enabled ? "On" : "Off"}</button></div>
        ${this._s.confirmOff && c.enabled ? `<div class="confirm" role="alertdialog" aria-label="Turn off control?"><div class="grow"><div>Turn off control?</div><div class="sub">The boiler goes back to its own settings. Rooms can no longer ask it for heat until you turn this on again.</div></div>
          <button class="btn sm quiet" data-act="control-keep">Keep on</button><button class="btn sm primary" data-act="control" data-v="off">Turn off</button></div>` : ""}
        <div class="row tall"><div class="grow"><div>After a power cut or restart</div><div class="sub">Applies when Home Assistant starts, for example after a power cut. "Resume" keeps control on if it was on before, so you no longer re-enable it by hand. After an ebusd or adapter blip, control stays as it was. The boiler is never left without a setpoint: until the first command, it runs on its own settings.</div></div>
          <div class="seg" role="group" aria-label="After a power cut or restart">${Object.entries(RESTART).map(([v, l]) => `<button class="${d.restart === v ? "on" : ""}" data-act="restart" data-v="${v}">${l}</button>`).join("")}</div></div>
        <div class="row tall"><div class="grow"><div>When nothing asks for heat</div><div class="sub">"Turn space heating off" saves gas: the boiler only makes hot water, and towel rails stay cold until a room calls. "Keep the lowest flow" keeps radiators lukewarm. Only while a module is linked; with nothing linked the fixed flow below is always sent.</div></div>
          <div class="seg" role="group" aria-label="When nothing asks for heat">${[[true, "Turn space heating off"], [false, "Keep the lowest flow"]].map(([v, l]) =>
            `<button class="${d.space_off_when_idle === v ? "on" : ""}" aria-pressed="${d.space_off_when_idle === v}" data-act="idle" data-v="${v}">${l}</button>`).join("")}</div></div>
        <div class="row tall"><div class="grow"><div>Flow target</div><div class="sub">${(d.flow_mode || "auto") === "manual"
          ? "Manual: the boiler gets the flow temperature you set, whenever anything wants heat. Radiator flow, adaptive flow and the floor's request are not used."
          : "Auto: the module picks the flow from who wants heat — the radiator flow (or adaptive flow) for radiator rooms, what the floor asks while its loops are open — and sends the highest."}</div></div>
          <div class="seg" role="group" aria-label="Flow target">${[["auto", "Auto"], ["manual", "Manual"]].map(([v, l]) =>
            `<button class="${(d.flow_mode || "auto") === v ? "on" : ""}" aria-pressed="${(d.flow_mode || "auto") === v}" data-act="flowmode" data-v="${v}">${l}</button>`).join("")}</div></div>
        ${d.flow_mode === "manual" ? `<div class="form">${field("flow_manual", "Flow temperature", "°C", "Sent whenever anything wants heat, whatever it is. Lowest and highest below still apply.", "Manual flow temperature")}</div>` : ""}
        <div class="form">
          ${field("flow_low", "Lowest flow temperature", "°C", "Never sent lower, even if every request is lower.")}
          ${field("flow_high", "Highest flow temperature", "°C", "The boiler itself stops at 75 °C (d.71).")}
          ${field("adaptive.base", "Radiator flow", "°C", "What a radiator room gets when it wants heat. Adaptive flow and the weather curve start from here.")}
          ${field("flow_unlinked", "Flow temperature when no module is linked", "°C", "", "Default flow temperature")}
          ${field("hot_water", "Hot water", "°C", "35–55 °C, the boiler's range.", "Hot water temperature")}
        </div>
        <div class="row tall"><div class="grow"><div>Start from a weather curve</div><div class="sub">Optional. Picks the radiator flow from the outdoor average instead of a fixed 40 °C: 40 °C at +10 °C outside, rising to 50 °C at −10 °C.</div></div>${check("adaptive.weather_curve", adaptive.weather_curve, "Weather curve")}</div></div></section>
      <section><div class="sl">Adaptive flow <span class="est">— off by default</span></div><div class="band">
        <div class="row tall"><div class="grow"><div>Raise a radiator request when a room heats too slowly</div><div class="sub">Each radiator room starts at the radiator flow and adds a step while it warms slower than the threshold. The boiler still takes the highest request. Steps come back down once the room is close to target.</div></div>${check("adaptive.enabled", adaptive.enabled, "Adaptive flow")}</div>
        <div class="form${adaptive.enabled ? "" : " dim"}">
          ${field("adaptive.step", "Step", "°C", "Added each time the room is too slow.")}
          ${field("adaptive.too_slow", "Too slow below", "°C/h over 45 min", "Heating rate measured by Room Thermostat.")}
          ${field("adaptive.wait_min", "Wait between steps", "min", "Gives the radiators time to respond.")}
          ${field("adaptive.ceiling", "Ceiling", "°C", "Never raised above this.")}
          ${field("adaptive.back_within", "Step back down within", "°C of target", "One step down per wait period.")}
        </div>
      </div></section>
      <section><div class="sl">Linked modules</div><div class="band">
        ${linkRow("room_thermostat", "Room Thermostat", "Rooms send heat requests to this boiler.")}
        ${linkRow("underfloor_heating", "Underfloor heating", "Shows the manifold here; while a floor loop is open, the floor asks for warm enough water, worked out from its recorded floor water.")}
      </div></section>
      <section><div class="sl">Boiler settings <span class="est">— set on the boiler</span></div><div class="band">${dset}
        <div class="row tall"><div class="grow small">This boiler does not report these settings over eBUS, so they cannot be shown here. Read or change them on the boiler: menu, then code 96. This module never writes them.</div></div></div></section>
      <section><div class="sl">Code reference <span class="est">— from the Protherm manual, in plain English</span></div>
        <div class="toolbar" style="margin-bottom:12px"><div class="seg" role="group" aria-label="Code type">${Object.entries(REF).map(([k, [l]]) =>
          `<button class="${this._s.ref === k ? "on" : ""}" data-act="ref" data-v="${k}">${l} · ${Object.keys(this._codes?.[k] || {}).length}</button>`).join("")}</div><span class="small">${REF[this._s.ref][1]}</span></div>
        <div class="band">${list}</div></section>
      <section><div class="sl">Connection</div><div class="band">
        <div class="row"><div class="grow small">Control message</div><span class="id">SetModeOverride · b510 00</span></div>
        <div class="row"><div class="grow small">Status</div><span class="${CONTROL[c.state][1]}">${c.state === "falling_back" ? "Not answering" : "Connected"}</span></div>
      </div></section>
      </main>`;
  }
}

customElements.define("ha-panel-ebus-boiler-page", EbusBoilerPage);
// The bare name too, for the preview harness, which mounts the element directly.
customElements.define("ebus-boiler-page", class extends EbusBoilerPage {});
