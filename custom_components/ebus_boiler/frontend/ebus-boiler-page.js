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

/* The boiler-water chart on the Chart kit: a right gutter for the latest values, and the events lane. */
.ck.bw{--pr:84px}
.bc-lbl{color:var(--ink)}
.bc-read .codeline{gap:0}
.bc-ev{position:relative;height:28px;margin:0 var(--pr) 0 var(--pl);border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.evw{position:absolute;top:50%;width:12px;height:12px;margin:-6px 0 0 -6px;display:block;z-index:4}
.evm{display:block;width:12px;height:12px;padding:0;border:2px solid var(--surface);transform:rotate(45deg);cursor:pointer;position:relative}
.evm::before{content:'';position:absolute;inset:-12px}
.evm:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.evm.k-flow{background:var(--c-flow)}
.evm.k-loop{background:var(--c-fret)}
.evm.k-hw{background:var(--c-hw)}
.evw .info-pop{top:calc(100% + 10px)}
.sw.tint{background:var(--muted);opacity:.35}
.sw.dia{width:9px;height:9px;transform:rotate(45deg)}
.cdates{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.cdates .inp{width:auto;min-width:0}
.dd-menu.r{left:auto;right:0}
@container page (max-width:760px){
 .ck.bw{--pr:62px}
 .ck.bw .ck-rl{font-size:10px}
 .cdates{flex-basis:100%}
 .cdates .inp{flex:1 1 110px;width:auto}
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
/* ===== phone header ("Module header" design, as on NSPanel Companion) =====
   On a desk nothing here shows: ☰ is hidden and the save bar sits in the header as it always has. */
.save-bar{display:flex;align-items:center;gap:12px}
.bar-icon{display:none}
@container page (max-width:760px){
 /* One line: ☰ (or ‹ on a sub-page), the name, its status and at most one icon. The actions used
    to share it, and the name was cut down to its first three letters to make room for them. The
    notch's inset goes on top of the 52px, not instead of any of it. */
 .appbar{min-height:calc(52px + env(safe-area-inset-top, 0px));padding:env(safe-area-inset-top, 0px) 8px 0;gap:4px;flex-wrap:nowrap}
 .bar-icon{display:flex;align-items:center;justify-content:center;flex:none;width:44px;height:44px;padding:0;border:0;border-radius:2px;background:transparent;color:var(--ink);cursor:pointer}
 .bar-icon:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
 .appbar .mark{margin-right:6px}
 .appname{font:700 18px/1.2 Barlow;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
 .appbar .status{padding:4px 8px;margin-left:4px}
 /* The header and the tabs stay at the top together: a bar with nothing under it reads as
    detached. 96px plus the notch, always. */
 .chrome{position:sticky;top:0;z-index:10;background:var(--canvas)}
 /* Save and Revert leave the header for the bottom of the screen, and only while there is
    something to save, something just saved or a problem to show. The page keeps room under its
    last row for the bar while it is there. */
 .save-bar{position:fixed;left:0;right:0;bottom:0;z-index:10;gap:8px;padding:10px 16px calc(10px + env(safe-area-inset-bottom, 0px));background:var(--surface);border-top:1px solid var(--line)}
 .save-bar.idle{display:none}
 .save-bar .save-state,.save-bar .save-state.ok,.save-bar button.save-state.bad{display:block;flex:1;min-width:0;max-width:none;font-size:14px;text-align:left;white-space:normal}
 .save-bar .btn{flex:none;height:44px}
 /* A class, not :has(): WebKit left the padding as it was when the bar came and went. */
 .bp.save-room main{padding-bottom:calc(88px + env(safe-area-inset-bottom, 0px))}
 /* The (i) is the bar's one icon, at its right end. The eBUS address goes the way the boiler's
    model already went at this width: it is for a desk, and it pushed the name out. */
 .appbar > .spacer{order:1}
 .appbar > .info-wrap{order:2;width:44px;height:44px;justify-content:center;margin-left:0}
 .appbar .id{display:none}
}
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
.empty{padding:20px 16px;color:var(--muted)}
@container page (max-width:760px){.row.ref > .grow{flex:1 1 0}}
.askrow{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.ask{display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:2px;background:var(--wash);color:var(--accent-ink);font:600 13px/1 Barlow,sans-serif}
.ask.none{background:var(--raised);color:var(--muted)}
.loops .lt{width:28px;height:28px;display:flex;align-items:center;justify-content:center;border:0;border-radius:2px;font:500 12px/1 'Roboto Mono',monospace;background:var(--raised);color:var(--muted);cursor:pointer}
.loops .lt.open{background:var(--c-return);color:#0E1012}
.loops .info-wrap{margin-left:0}
.hatched{background-image:repeating-linear-gradient(45deg,transparent 0 3px,rgba(255,255,255,.18) 3px 5px)}
`;

/** The phone header's icons: stroke glyphs that take the text colour (the same as NSPanel Companion's). */
const BAR_ICONS = {
  menu: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  back: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
};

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
/** A moment's day as YYYY-MM-DD in a time zone (Home Assistant's), falling back to the browser's. */
const isoDayIn = (d, tz) => {
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: tz || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).format(d); } catch (_e) { return isoOf(d); }
};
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

// =================================================================================================
// Chart kit — one chart that behaves as the Boiler History chart does: ‹ − + › to move and zoom,
// drag (and pinch) to move, Ctrl/⌘ + wheel to zoom, double-click to show everything, tap a column
// to read every visible series (with "was" values when comparing), a crosshair, and legend chips
// that switch series on and off. Self-contained, so it can be copied whole into the Boiler and
// Underfloor heating pages: add CK_STYLES to the page's styles, make one `new ChartKit({ render })`,
// send it the stack's pointer, wheel and dblclick events and every click whose data-act starts
// with "ck-". A chart is drawn with `kit.html(key, config)`; what it shows (zoom, the moment being
// read, hidden series) is kept per key in the kit, so a live update redraws without losing it.
// =================================================================================================
const CK_STYLES = `
.ck{--pl:34px;--pr:0px;position:relative}
.ck.dual{--pr:40px}
.ck-top{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;margin-bottom:10px}
.ck-top > .small{flex:1 1 260px;min-width:0}
.ck-ctl{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.seg.zoom button{min-width:36px;font-size:16px;padding:0 10px}
.seg.zoom button:disabled{color:var(--disabled);cursor:default}
.bc-read{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;min-height:40px;padding:8px 12px;background:var(--canvas);border:1px solid var(--line);margin-bottom:14px;font:400 13px/1.3 Barlow}
.bc-t{font:500 13px/1 'Roboto Mono',monospace;color:var(--ink)}
.bc-v{display:inline-flex;align-items:center;gap:6px;color:var(--muted);white-space:nowrap}
.bc-v b{color:var(--ink);font-weight:600;font-variant-numeric:tabular-nums}
.bc-v .was{font-size:12px}
.bc-v.wrap{white-space:normal;display:inline}
.ck-stack{position:relative;touch-action:pan-y;cursor:grab;-webkit-user-select:none;user-select:none}
.ck-stack.dragging{cursor:grabbing}
.ck-pt{font:600 12px/1.3 Barlow;color:var(--muted);margin:14px 0 6px var(--pl)}
.ck-pt:first-child{margin-top:0}
.ck-pt .small{font-weight:400}
.ck-p{position:relative;margin:0 var(--pr) 0 var(--pl)}
.ck-p svg{position:absolute;inset:0;width:100%;height:100%;overflow:hidden}
.ck-y{position:absolute;left:calc(-1 * var(--pl));width:calc(var(--pl) - 6px);text-align:right;font:400 11px/1 Barlow;color:var(--muted);transform:translateY(-50%);white-space:nowrap}
.ck-y.r{left:auto;right:calc(-1 * var(--pr));width:calc(var(--pr) - 6px);text-align:left}
.ck-rl{position:absolute;left:calc(100% + 6px);transform:translateY(-50%);font:600 12px/1 Barlow;white-space:nowrap}
.ck-empty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;font:400 13px/1.45 Barlow;color:var(--muted)}
.ck-lanes{display:flex;flex-direction:column;gap:6px;margin:12px var(--pr) 0 0}
.ck-lane{display:grid;grid-template-columns:var(--pl) minmax(0,1fr);align-items:center}
.ck-lane .ln{font:600 10px/1 Barlow;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);overflow:hidden;white-space:nowrap}
.ck-lane svg{display:block;width:100%;height:12px;background:var(--raised)}
.cx{position:absolute;top:0;bottom:0;width:0;border-left:1px dashed var(--ink);opacity:.6;pointer-events:none;z-index:2}
.csnap{position:absolute;top:0;bottom:0;left:var(--pl);right:var(--pr);display:flex;z-index:3}
.csnap button{flex:1;min-width:0;border:0;background:transparent;padding:0;cursor:crosshair}
.csnap button:hover{background:rgba(127,127,127,.08)}
.csnap button:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.ck-xax{position:relative;height:14px;margin:8px var(--pr) 0 var(--pl);font:400 11px/1 Barlow;color:var(--muted)}
.ck-xax span{position:absolute;top:0;white-space:nowrap}
.lg{display:inline-flex;align-items:center;gap:6px;background:none;border:1px solid var(--line);border-radius:2px;padding:4px 8px;color:var(--muted);font:400 12px/1 Barlow;cursor:pointer}
.lg.off{opacity:.55;text-decoration:line-through}
.lg:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.lg-hint{align-self:center}
.charthint{color:var(--muted);font:400 12px/1.4 Barlow;margin-left:auto;align-self:center}
.sw.dash{background:none;border-top:2px dashed var(--c-set);height:0}
.sw.odash{background:none;border-top:2px dashed var(--c-out);height:0}
.sw.fdash{background:none;border-top:2px dashed var(--c-floor);height:0}
@container page (max-width:760px){
 .charthint{margin-left:0;flex-basis:100%}
 .ck-xax span.alt{display:none}
 .ck.slim{--pr:0px}
 .ck.slim .ck-rl{display:none}
}
`;

class ChartKit {
  /** host: { render() } — the page redraws itself; the kit only keeps what each chart shows. */
  constructor(host) {
    this.host = host;
    this.st = {};
    this.cfg = {};
    this.g = null;
    this.moved = false;
    this.dragEnd = 0;
  }

  static esc(v) {
    return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  /** What one chart shows: span and offset from the end (seconds), the moment read, hidden series. */
  state(key) {
    return (this.st[key] ||= { span: null, off: 0, at: null, hidden: new Set() });
  }

  /** A new range: show all of it and read the default moment again. Hidden series stay hidden. */
  reset(key) {
    const s = this.state(key);
    Object.assign(s, { span: null, off: 0, at: null });
  }

  _clamp(key) {
    const s = this.state(key), c = this.cfg[key];
    if (!c) return s;
    const full = Math.max(1, c.end - c.start);
    const min = Math.min(c.min || full, full);
    let span = s.span == null ? full : Math.min(Math.max(s.span, min), full);
    if (c.unit) span = Math.min(full, Math.max(c.unit, Math.round(span / c.unit) * c.unit));
    s.span = span >= full ? null : span;
    let off = Math.min(Math.max(s.off, 0), full - span);
    if (c.unit) off = Math.round(off / c.unit) * c.unit;
    s.off = Math.min(Math.max(off, 0), full - span);
    return s;
  }

  /** The window being shown: t0…t1 and x(t) across a 1000-wide plot. */
  win(key) {
    const c = this.cfg[key];
    const s = this._clamp(key);
    const full = Math.max(1, c.end - c.start);
    const span = s.span == null ? full : s.span;
    const t1 = c.end - s.off, t0 = t1 - span;
    return { t0, t1, span, full, off: s.off, hidden: s.hidden,
      x: (t) => ((t - t0) / span) * 1000, f: (t) => (t - t0) / span,
      atStart: s.off >= full - span - 0.5, atEnd: s.off <= 0.5 };
  }

  // ---- clicks: ck-nav (key:how), ck-pick (key:t), ck-series (key:id), ck-reset (key) ----------

  click(act, v) {
    const i = v.indexOf(":");
    const key = i < 0 ? v : v.slice(0, i), arg = i < 0 ? "" : v.slice(i + 1);
    if (!this.cfg[key]) return;
    const s = this.state(key);
    if (act === "ck-pick") {
      // A drag ends on a column; that is not a tap.
      if (Date.now() - this.dragEnd < 400) return;
      s.at = Number(arg);
    } else if (act === "ck-series") {
      s.hidden.has(arg) ? s.hidden.delete(arg) : s.hidden.add(arg);
    } else if (act === "ck-reset") {
      this.reset(key);
    } else if (act === "ck-nav") {
      const w = this.win(key);
      if (arg === "back") s.off = w.off + w.span / 2;
      else if (arg === "fwd") s.off = w.off - w.span / 2;
      else {
        const span = arg === "in" ? w.span / 2 : w.span * 2;
        // Zoom about the moment being read; with none, the right edge stays put.
        const mid = s.at != null && s.at >= w.t0 && s.at <= w.t1 ? s.at : null;
        s.span = span;
        s.off = mid == null ? w.off : this.cfg[key].end - (mid + span / 2);
      }
    }
    this._clamp(key);
    this.host.render();
  }

  // ---- gestures --------------------------------------------------------------------------------

  down(e) {
    const stack = e.target.closest?.("[data-ck]");
    if (!stack || !this.cfg[stack.dataset.ck]) return;
    const key = stack.dataset.ck;
    // A first finger starts a new gesture. A finger whose lift never reached the page (the element
    // under it redrawn mid-drag) must not linger and turn this tap into a pinch.
    if (!this.g || this.g.key !== key || e.isPrimary) this.g = { key, pointers: new Map() };
    const g = this.g;
    g.stack = stack;
    g.pointers.set(e.pointerId, { x: e.clientX, x0: e.clientX });
    for (const p of g.pointers.values()) p.x0 = p.x;
    const w = this.win(key);
    g.start = { span: w.span, off: w.off, width: stack.getBoundingClientRect().width || 1 };
    if (g.pointers.size === 2) { const [p, q] = [...g.pointers.values()]; g.pinch0 = Math.abs(p.x - q.x) || 1; }
    this.moved = false;
  }

  move(e) {
    const g = this.g;
    if (!g || !g.pointers.has(e.pointerId)) return;
    g.pointers.get(e.pointerId).x = e.clientX;
    const s = this.state(g.key);
    if (g.pointers.size === 1) {
      const dx = e.clientX - g.pointers.get(e.pointerId).x0;
      if (Math.abs(dx) < 6 && !this.moved) return;
      // Hold the finger only once it drags: held from the start, a plain click lands on the
      // chart instead of the moment under it, and the read-out never moves.
      if (!g.drag) { try { g.stack.setPointerCapture(e.pointerId); } catch (_) { /* not every browser allows it */ } }
      this.moved = true;
      g.drag = true;
      s.span = g.start.span;
      s.off = g.start.off + (dx / g.start.width) * g.start.span; // drag right = back in time
    } else if (g.pointers.size === 2 && g.pinch0) {
      const [p, q] = [...g.pointers.values()];
      this.moved = true;
      g.drag = true;
      s.span = g.start.span * (g.pinch0 / (Math.abs(p.x - q.x) || 1));
    }
    this._clamp(g.key);
    this._frame ||= requestAnimationFrame(() => { this._frame = null; this.host.render(); });
  }

  up(e) {
    const g = this.g;
    if (!g) return;
    g.pointers.delete(e.pointerId);
    if (!g.pointers.size) {
      const was = g.drag;
      this.g = null;
      if (was) { this.dragEnd = Date.now(); this.moved = false; this.host.render(); }
    }
  }

  wheel(e) {
    const stack = e.target.closest?.("[data-ck]");
    if (!stack || !this.cfg[stack.dataset.ck] || !(e.ctrlKey || e.metaKey)) return; // plain scrolling scrolls the page
    e.preventDefault();
    const w = this.win(stack.dataset.ck);
    this.state(stack.dataset.ck).span = w.span * (e.deltaY > 0 ? 1.25 : 1 / 1.25);
    this._clamp(stack.dataset.ck);
    this.host.render();
  }

  dbl(e) {
    const stack = e.target.closest?.("[data-ck]");
    if (!stack || !this.cfg[stack.dataset.ck]) return;
    this.reset(stack.dataset.ck);
    this.host.render();
  }

  // ---- helpers for the charts' own drawing -----------------------------------------------------

  /** Evenly spaced values over start…end as [t, v] at each bucket's middle. */
  static buckets(values, start, end) {
    const n = (values || []).length;
    const step = (end - start) / Math.max(1, n);
    return (values || []).map((v, i) => [start + (i + 0.5) * step, typeof v === "number" && Number.isFinite(v) ? v : null]);
  }

  /** The point nearest t, within `within` seconds; null when there is none or it has no value. */
  static at(points, t, within = Infinity) {
    if (!points || !points.length) return null;
    let lo = 0, hi = points.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (points[mid][0] < t) lo = mid + 1; else hi = mid; }
    const cand = [points[lo], points[lo - 1]].filter(Boolean).sort((a, b) => Math.abs(a[0] - t) - Math.abs(b[0] - t))[0];
    return cand && Math.abs(cand[0] - t) <= within ? cand : null;
  }

  /** Path data for the points inside the window (one either side), broken where nothing was recorded. */
  static path(points, w, y) {
    const out = [];
    let open = false;
    const n = (points || []).length;
    for (let i = 0; i < n; i++) {
      const [t, v] = points[i];
      const next = points[i + 1], prev = points[i - 1];
      if (t < w.t0 && !(next && next[0] >= w.t0)) continue;
      if (t > w.t1 && !(prev && prev[0] <= w.t1)) continue;
      if (v === null || v === undefined) { open = false; continue; }
      out.push(`${open ? "L" : "M"}${w.x(t).toFixed(1)} ${y(v).toFixed(1)}`);
      open = true;
    }
    return out.join(" ");
  }

  /** Values of the points inside the window. */
  static seen(points, w) {
    return (points || []).filter(([t, v]) => t >= w.t0 && t <= w.t1 && typeof v === "number").map(([, v]) => v);
  }

  /** Spans [a, b] as rects across the plot. */
  static spans(spans, w, height, fill) {
    return (spans || []).filter(([a, b]) => b > w.t0 && a < w.t1).map(([a, b]) => {
      const x0 = Math.max(0, w.x(a)), x1 = Math.min(1000, w.x(b));
      return `<rect x="${x0.toFixed(1)}" y="0" width="${Math.max(1, x1 - x0).toFixed(1)}" height="${height}" fill="${fill}"></rect>`;
    }).join("");
  }

  /** A tick ladder: lo…hi in `step`s, with y(v) for a plot `height` high. */
  static scale(lo, hi, height, step) {
    const y = (v) => height - ((v - lo) / Math.max(1e-9, hi - lo)) * height;
    const ticks = [];
    for (let v = hi; v >= lo - 1e-9; v -= step) ticks.push({ v: Math.round(v * 100) / 100, y: y(v), top: `${((y(v) / height) * 100).toFixed(2)}%` });
    return { lo, hi, y, ticks };
  }

  static grid(ticks, extra = "") {
    return ticks.map((t) => `<line x1="0" x2="1000" y1="${t.y.toFixed(1)}" y2="${t.y.toFixed(1)}" stroke="var(--line)" stroke-width="1" vector-effect="non-scaling-stroke"${extra}></line>`).join("");
  }

  static ylabs(ticks, fmt, right = false) {
    return ticks.map((t) => `<div class="ck-y${right ? " r" : ""}" style="top:${t.top}">${ChartKit.esc(fmt(t.v))}</div>`).join("");
  }

  static two(n) { return String(n).padStart(2, "0"); }

  /** Clock-aligned time labels for the window, as the Underfloor heating page's _clockAxis. */
  static axis(w, { now = null } = {}) {
    const D = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const hours = w.span / 3600;
    const marks = [];
    const d = new Date(w.t0 * 1000);
    const hm = (x) => `${ChartKit.two(x.getHours())}:${ChartKit.two(x.getMinutes())}`;
    if (hours <= 80) {
      const every = hours <= 3 ? 0.5 : hours <= 8 ? 1 : hours <= 30 ? 3 : 12;
      d.setMinutes(0, 0, 0);
      for (let t = d.getTime() / 1000; t <= w.t1; t += 1800) {
        const x = new Date(t * 1000), h = x.getHours() + x.getMinutes() / 60;
        if (t < w.t0 || Math.abs(h / every - Math.round(h / every)) > 1e-6) continue;
        marks.push([t, every >= 12 ? `${D[x.getDay()]} ${hm(x)}` : hm(x)]);
      }
    } else {
      const days = w.span / 86400;
      const every = days <= 10 ? 1 : days <= 20 ? 2 : days <= 45 ? 5 : days <= 100 ? 14 : 30;
      d.setHours(12, 0, 0, 0);
      const marksAll = [];
      for (; d.getTime() / 1000 <= w.t1; d.setDate(d.getDate() + 1)) if (d.getTime() / 1000 >= w.t0) marksAll.push(new Date(d));
      // Counted back from the latest day, so the newest day is always labelled.
      marksAll.reverse().forEach((x, k) => { if (k % every === 0) marks.push([x.getTime() / 1000, days <= 10 ? `${D[x.getDay()]} ${x.getDate()}` : `${x.getDate()} ${M[x.getMonth()]}`]); });
      marks.reverse();
    }
    const out = [];
    let k = 0;
    if (now != null && now >= w.t0 && now <= w.t1) out.push(`<span style="left:${(w.f(now) * 100).toFixed(2)}%;transform:${w.f(now) < 0.02 ? "none" : "translateX(-50%)"}">now</span>`);
    for (const [t, label] of marks) {
      const p = w.f(t) * 100;
      if (now != null && Math.abs(p - w.f(now) * 100) < 9) continue;
      const tr = p < 2 ? "none" : p > 98 ? "translateX(-100%)" : "translateX(-50%)";
      out.push(`<span${k++ % 2 ? ' class="alt"' : ""} style="left:${p.toFixed(2)}%;transform:${tr}">${ChartKit.esc(label)}</span>`);
    }
    return out.join("");
  }

  // ---- the chart -------------------------------------------------------------------------------

  /**
   * config:
   *   start, end      the whole range (seconds); min: the shortest window; unit: snap the window to whole units
   *   summary(w)      the line above the chart
   *   controls        extra html beside ‹ − + › (range presets, dates)
   *   readout(t, w)   → { t, time, vals: [{k, v, was, swc, sw}], tail } for the moment t
   *   defaultAt       "end" (latest, the default) or "start" (now, for a forecast); latest: the word after it
   *   panels(w)       the plots, lanes and labels inside the stack (w.at is the moment read)
   *   snaps(w)        the moments the tap columns read (default 48 even columns)
   *   axis(w)         the time labels (default ChartKit.axis)
   *   legend          [{id, label, swc, sw}] chips; extras: html after them; hint: the words at the end
   *   cls             "dual" for a right-hand axis, "slim" to drop the right gutter on a phone
   */
  html(key, c) {
    this.cfg[key] = { start: c.start, end: c.end, min: c.min, unit: c.unit };
    const s = this.state(key);
    const w = this.win(key);
    const E = ChartKit.esc;
    const atRaw = s.at != null && s.at >= w.t0 && s.at <= w.t1 ? s.at : null;
    const fallback = c.defaultAt === "start" ? w.t0 : w.t1;
    const rd = c.readout(atRaw ?? fallback, w) || { t: atRaw ?? fallback, time: "", vals: [] };
    const edge = c.defaultAt === "start" ? w.atStart : w.atEnd;
    w.at = rd.t;
    const nav = `<div class="seg zoom" role="group" aria-label="Move and zoom the chart">
      <button type="button" data-act="ck-nav" data-v="${E(key)}:back" aria-label="Earlier"${w.atStart ? " disabled" : ""}>‹</button><button type="button" data-act="ck-nav" data-v="${E(key)}:out" aria-label="Zoom out"${w.span >= w.full ? " disabled" : ""}>−</button><button type="button" data-act="ck-nav" data-v="${E(key)}:in" aria-label="Zoom in"${w.span <= Math.min(c.min || w.full, w.full) + 1 ? " disabled" : ""}>+</button><button type="button" data-act="ck-nav" data-v="${E(key)}:fwd" aria-label="Later"${w.atEnd ? " disabled" : ""}>›</button></div>`;
    const read = `<div class="bc-read" aria-live="polite"><span class="bc-t">${E(rd.time)}${atRaw == null && edge && c.latest ? E(c.latest) : ""}</span>${
      rd.vals.map((v) => `<span class="bc-v">${v.swc ? `<i class="${E(v.swc)}" style="${E(v.sw || "")}"></i>` : ""}${E(v.k)} <b>${E(v.v)}</b>${v.was != null ? `<span class="was">was ${E(v.was)}</span>` : ""}</span>`).join("")}${
      rd.tail ? `<span class="bc-v small wrap">${E(rd.tail)}</span>` : ""}</div>`;
    const snaps = c.snaps ? c.snaps(w) : Array.from({ length: 48 }, (_, k) => w.t0 + ((k + 0.5) * w.span) / 48);
    const label = c.snapLabel || ((t) => new Date(t * 1000).toLocaleString());
    const cross = rd.t >= w.t0 && rd.t <= w.t1 ? `<div class="cx" style="left:calc(var(--pl) + (100% - var(--pl) - var(--pr)) * ${w.f(rd.t).toFixed(4)})"></div>` : "";
    const dragging = this.g && this.g.key === key && this.g.drag;
    const changed = w.span < w.full || w.off > 0.5;
    const chips = (c.legend || []).map((g) => {
      const off = s.hidden.has(g.id);
      return `<button type="button" class="lg${off ? " off" : ""}" aria-pressed="${!off}" data-act="ck-series" data-v="${E(key)}:${E(g.id)}"><i class="${E(g.swc)}" style="${E(off ? "" : g.sw || "")}"></i>${E(g.label)}</button>`;
    }).join("");
    const hint = changed ? `<button type="button" class="btn sm quiet" data-act="ck-reset" data-v="${E(key)}">${E(c.resetWord || "Show the whole range")}</button>`
      : E(`${c.hint || "Tap the chart to read it"} · ‹ › to move, − + to zoom · or drag the chart`);
    return `<div class="chart"><div class="ck${c.cls ? ` ${c.cls}` : ""}">
      <div class="ck-top"><span class="small">${E(c.summary ? c.summary(w) : "")}</span><div class="ck-ctl">${nav}${c.controls || ""}</div></div>
      ${read}
      <div class="ck-stack${dragging ? " dragging" : ""}" data-ck="${E(key)}">
        ${c.panels(w)}
        ${cross}
        <div class="csnap">${snaps.map((t) => `<button type="button" data-act="ck-pick" data-v="${E(key)}:${Math.round(t)}" aria-label="Read ${E(label(t))}"></button>`).join("")}</div>
      </div>
      <div class="ck-xax">${c.axis ? c.axis(w) : ChartKit.axis(w)}</div>${c.after || ""}
    </div></div>
    <div class="legend"><span class="small lg-hint">Show:</span>${chips}${c.extras || ""}<span class="charthint">${hint}</span></div>`;
  }
}
// ===================================================== end of the Chart kit ======================

// =================================================================================================
// Period picker kit — the one period picker every chart page uses, as the Boiler's History had it:
// ‹ › step the period, the period button opens presets beside a two-month calendar (one month, as a
// sheet from the bottom, on a phone), and "vs" opens what to compare with. Self-contained, so it is
// copied whole between the Boiler, Room Thermostat and Underfloor heating pages: add PK_STYLES to the
// page's styles, make one `new PeriodKit({ render, tz })`, send it every click whose data-act starts
// with "pp-" and call `kit.place(root)` after each render. A picker is drawn with `kit.bar(key, cfg)`
// and read with `kit.sel(key, cfg)`; what it holds (the period, the comparison, an open panel and its
// draft) is kept per key in the kit, so a redraw keeps it. Days are Home Assistant's (tz()).
// cfg:
//   presets   the periods offered, in order: h6 h24 d3 (rolling up to now), today yesterday last7
//             last30 last90 month lastmonth since, custom (the calendar)
//   initial   the preset a fresh picker shows
//   compare   the comparisons offered, in order: previous before_module lastyear custom none; [] = none
//   first     the earliest day that can be picked (YYYY-MM-DD), or null
//   maxDays   the longest period in days, or null
//   since     the first day of "Since this module", or null (the preset is then off)
//   before    [first, last] days of "Before this module", or null (the comparison is then off)
//   yearDays  last year as this many days back (364 keeps the weekday); default the same date
//   note      (draft, isCompare) => words added to the panel's footer, or null
//   onChange  (sel) => …, after a period or a comparison is applied or stepped
// sel: { preset, label, rolling, hours (rolling) | null, days [first, last] | null, start, end (seconds),
//   cmp: { kind: previous | lastyear | before_module | custom | none, label, days [first, last] | null,
//   shiftDays (custom on hours: the same hours that many days before) | null, start, end (seconds) | null } }
// =================================================================================================
const PK_STYLES = `
.pk-bar{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.pk-group{position:relative;display:inline-flex;gap:4px;align-items:center;min-width:0}
.pk-vs{font:400 13px/1.45 Barlow,sans-serif;color:var(--muted)}
.pk-nav{height:28px;width:36px;padding:0;display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--line);border-radius:2px;background:var(--raised);color:var(--ink);font:600 16px/1 Barlow,sans-serif;cursor:pointer;white-space:nowrap}
.pk-nav:disabled{color:var(--disabled);opacity:.45;cursor:default}
.pk-btn{height:36px;min-width:0;padding:0 32px 0 12px;background:var(--canvas);border:1px solid var(--line);border-radius:2px;font:600 14px/1 Barlow,sans-serif;color:var(--ink);position:relative;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer;text-align:left}
.pk-btn::after{content:'▾';position:absolute;right:12px;top:50%;transform:translateY(-50%);color:var(--muted)}
.pk-nav:focus-visible,.pk-btn:focus-visible,.pk-act:focus-visible,.pk-presets button:focus-visible,.pk-grid button:focus-visible,.pk-mh button:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.pk-scrim{position:fixed;inset:0;z-index:29}
.pk-panel{position:absolute;top:calc(100% + 8px);left:0;z-index:30;display:grid;width:max-content;grid-template-columns:220px auto;background:var(--surface);border:1px solid var(--line);box-shadow:0 8px 24px rgba(0,0,0,.35);max-width:calc(100vw - 32px);text-align:left}
.pk-presets{display:flex;flex-direction:column;padding:8px;border-right:1px solid var(--line);gap:2px}
.pk-title{font:600 11px/1 Barlow,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);padding:8px 10px 6px}
.pk-presets button{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:left;padding:8px 10px;border:0;border-radius:2px;background:none;color:var(--ink);font:400 14px/1.2 Barlow,sans-serif;cursor:pointer}
.pk-presets button .meta{font-size:12px;color:var(--muted)}
.pk-presets button.on{background:var(--wash);box-shadow:inset 3px 0 0 var(--accent)}
.pk-presets button:disabled{color:var(--disabled);cursor:default}
.pk-presets button:disabled .meta{color:var(--disabled)}
.pk-cals{display:flex;flex-direction:column;min-width:0}
.pk-months{display:flex;gap:24px;padding:16px 20px}
.pk-mh{display:flex;align-items:center;justify-content:space-between;gap:8px;font:600 14px/1 Barlow,sans-serif;color:var(--ink);margin-bottom:12px;min-height:28px}
.pk-mh button{width:28px;height:28px;border:0;background:none;color:var(--ink);font-size:16px;cursor:pointer;border-radius:2px}
.pk-mh button:disabled{visibility:hidden}
.pk-month.second .pk-mh button[data-v$="|-1"]{visibility:hidden}
.pk-grid{display:grid;grid-template-columns:repeat(7,36px);gap:2px}
.pk-grid .dow{font:600 11px/1 Barlow,sans-serif;color:var(--muted);text-align:center;padding:6px 0}
.pk-grid button{height:36px;border:0;background:none;color:var(--ink);font:400 14px/1 Barlow,sans-serif;cursor:pointer;border-radius:2px;font-variant-numeric:tabular-nums}
.pk-grid button.in{background:var(--wash)}
.pk-grid button.end{background:var(--accent);color:var(--on-accent);font-weight:700}
.pk-grid button.today{box-shadow:inset 0 0 0 1px var(--line)}
.pk-grid button:disabled{color:var(--disabled);cursor:default}
.pk-grid .blank{visibility:hidden}
.pk-foot{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 20px;border-top:1px solid var(--line)}
.pk-foot .pk-sel{min-width:0;flex:1 1 180px;font:400 13px/1.45 Barlow,sans-serif;color:var(--muted)}
.pk-act{height:28px;padding:0 12px;display:inline-flex;align-items:center;border:1px solid var(--line);border-radius:2px;background:var(--raised);color:var(--ink);font:600 13px/1 Barlow,sans-serif;cursor:pointer;white-space:nowrap}
.pk-act.quiet{background:transparent;border-color:transparent;color:var(--muted)}
.pk-act.primary{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
.pk-act:disabled{opacity:.45;cursor:default}
@container page (max-width:760px){
 .pk-panel{position:fixed;left:0;right:0;top:auto;bottom:0;width:auto;max-width:none;max-height:88vh;overflow:auto;grid-template-columns:1fr;border-radius:12px 12px 0 0;padding-bottom:env(safe-area-inset-bottom, 0px)}
 .pk-presets{flex-direction:row;flex-wrap:wrap;border-right:0;border-bottom:1px solid var(--line);gap:6px}
 .pk-title{width:100%}
 .pk-presets button{border:1px solid var(--line);padding:8px 12px}
 .pk-presets button .meta{display:none}
 .pk-months{justify-content:center;padding:16px}
 .pk-month.first{display:none}
 .pk-month.second .pk-mh button[data-v$="|-1"]:not(:disabled){visibility:visible}
 .pk-scrim{background:rgba(0,0,0,.5)}
 .pk-month{flex:1;max-width:420px}
 .pk-grid{grid-template-columns:repeat(7,minmax(36px,1fr))}
 .pk-foot{padding:12px 16px}
}
`;

class PeriodKit {
  /** host: { render(), tz() } — the page redraws itself and knows Home Assistant's time zone. */
  constructor(host) {
    this.host = host;
    this.st = {};
    this.cfg = {};
    this.open = null; // { key, which: "range" | "cmp", draft }
  }

  static PRESETS = {
    h6: ["Last 6 h", 6], h24: ["Last 24 h", 24], d3: ["Last 3 days", 72],
    today: ["Today"], yesterday: ["Yesterday"], last7: ["Last 7 days"], last30: ["Last 30 days"], last90: ["Last 90 days"],
    month: ["This month"], lastmonth: ["Last month"], since: ["Since this module"], custom: ["Custom range"],
  };

  static COMPARE = { previous: "Previous period", before_module: "Before this module ≈", lastyear: "Same period last year", custom: "Custom range", none: "Nothing" };

  static esc(v) {
    return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // ---- days as YYYY-MM-DD; noon keeps a day clear of DST edges -----------------------------------

  static dOf(iso) { return new Date(iso + "T12:00"); }
  static isoOf(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
  static addDays(iso, n) { const d = PeriodKit.dOf(iso); d.setDate(d.getDate() + n); return PeriodKit.isoOf(d); }
  static addMonths(iso, n) { const d = PeriodKit.dOf(iso); d.setDate(1); d.setMonth(d.getMonth() + n); return PeriodKit.isoOf(d); }
  static monthEnd(iso) { const d = PeriodKit.dOf(iso); d.setMonth(d.getMonth() + 1, 0); return PeriodKit.isoOf(d); }
  static daysIn(a, b) { return Math.round((PeriodKit.dOf(b) - PeriodKit.dOf(a)) / 86400000) + 1; }
  static minIso(a, b) { return a < b ? a : b; }
  static maxIso(a, b) { return a > b ? a : b; }
  static yearBack(iso) { const d = PeriodKit.dOf(iso); d.setFullYear(d.getFullYear() - 1); return PeriodKit.isoOf(d); }
  static dayMon(iso) { const d = PeriodKit.dOf(iso); return `${d.getDate()} ${d.toLocaleDateString([], { month: "short" })}`; }
  static monthName(iso, withYear) { return PeriodKit.dOf(iso).toLocaleDateString([], withYear ? { month: "long", year: "numeric" } : { month: "long" }); }

  /** "16 Nov", "10 – 16 Nov", "28 Oct – 3 Nov", "October" (a whole month), with the year when not this one. */
  static fmtRange(a, b, thisYear = String(new Date().getFullYear())) {
    const yr = !a.startsWith(thisYear) || !b.startsWith(thisYear);
    if (a === b) return PeriodKit.dayMon(a) + (yr ? ` ${a.slice(0, 4)}` : "");
    if (a.endsWith("-01") && b === PeriodKit.monthEnd(a)) return PeriodKit.monthName(a, yr);
    if (a.slice(0, 7) === b.slice(0, 7)) return `${PeriodKit.dOf(a).getDate()} – ${PeriodKit.dayMon(b)}${yr ? ` ${b.slice(0, 4)}` : ""}`;
    return `${PeriodKit.dayMon(a)} – ${PeriodKit.dayMon(b)}${yr ? ` ${b.slice(0, 4)}` : ""}`;
  }

  // ---- moments in Home Assistant's time zone ------------------------------------------------------

  static dayIn(t, tz) {
    try { return new Intl.DateTimeFormat("en-CA", { timeZone: tz || undefined, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t * 1000)); }
    catch (_e) { return PeriodKit.isoOf(new Date(t * 1000)); }
  }

  static hmIn(t, tz) {
    try { return new Intl.DateTimeFormat("en-GB", { timeZone: tz || undefined, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(t * 1000)); }
    catch (_e) { const d = new Date(t * 1000); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; }
  }

  /** Seconds at a day's midnight in a time zone; asking the zone's clock twice covers a DST edge. */
  static midnight(iso, tz) {
    const [y, mo, d] = iso.split("-").map(Number);
    const want = Date.UTC(y, mo - 1, d);
    try {
      const f = new Intl.DateTimeFormat("en-US", { timeZone: tz || undefined, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
      let t = want;
      for (let i = 0; i < 3; i++) {
        const p = Object.fromEntries(f.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
        const wall = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) % 24, Number(p.minute), Number(p.second));
        if (!Number.isFinite(wall)) throw new Error("unreadable");
        if (wall === want) break;
        t += want - wall;
      }
      return t / 1000;
    } catch (_e) {
      return new Date(y, mo - 1, d).getTime() / 1000;
    }
  }

  /** "30 Nov 14:00 – 20:00", "29 Nov 14:00 – 30 Nov 14:00" */
  static fmtMoments(t0, t1, tz) {
    const a = PeriodKit.dayIn(t0, tz), b = PeriodKit.dayIn(t1, tz);
    const yr = b.slice(0, 4) !== PeriodKit.dayIn(Date.now() / 1000, tz).slice(0, 4) ? ` ${b.slice(0, 4)}` : "";
    return a === b ? `${PeriodKit.dayMon(a)}${yr} ${PeriodKit.hmIn(t0, tz)} – ${PeriodKit.hmIn(t1, tz)}`
      : `${PeriodKit.dayMon(a)} ${PeriodKit.hmIn(t0, tz)} – ${PeriodKit.dayMon(b)}${yr} ${PeriodKit.hmIn(t1, tz)}`;
  }

  // ---- state --------------------------------------------------------------------------------------

  tz() { return this.host.tz?.(); }
  today() { return PeriodKit.dayIn(Date.now() / 1000, this.tz()); }
  /** Now, to the minute: a question about a rolling period stays the same for a minute. */
  now() { return Math.floor(Date.now() / 60000) * 60; }

  state(key, cfg) {
    if (cfg) this.cfg[key] = cfg;
    const c = this.cfg[key] || {};
    if (!this.st[key]) {
      const p = c.initial || (c.presets || ["last7"])[0];
      this.st[key] = { period: this._periodOf(p, c) || { preset: "custom", start: this.today(), end: this.today() }, cmp: { kind: "none" } };
    }
    return this.st[key];
  }

  /** Set a picker from the page (a preset key, or {start, end} days), as if it had been applied. */
  set(key, { period, cmp } = {}, quiet = false) {
    const s = this.state(key), c = this.cfg[key] || {};
    if (period) s.period = typeof period === "string" ? this._periodOf(period, c) || s.period : { preset: "custom", ...period };
    if (cmp) s.cmp = typeof cmp === "string" ? { kind: cmp } : cmp;
    if (!quiet) this._changed(key);
  }

  _hours(preset) { return PeriodKit.PRESETS[preset]?.[1] || null; }

  /** A preset's period: rolling hours, or days; null when it cannot be had (Since, before a takeover). */
  _periodOf(preset, c) {
    if (this._hours(preset)) return { preset, hours: this._hours(preset) };
    const t = this.today(), A = PeriodKit.addDays, M = PeriodKit.addMonths;
    const r = {
      today: [t, t], yesterday: [A(t, -1), A(t, -1)], last7: [A(t, -6), t], last30: [A(t, -29), t], last90: [A(t, -89), t],
      month: [t.slice(0, 8) + "01", t], lastmonth: [M(t, -1), PeriodKit.monthEnd(M(t, -1))],
      since: c.since ? [c.since, t] : null,
    }[preset];
    return r ? { preset, start: r[0], end: r[1] } : null;
  }

  /** The period as moments: rolling hours end now; days run from the first midnight to the one after the last. */
  _window(p) {
    if (p.hours) { const end = this.now(); return [end - p.hours * 3600, end]; }
    if (p.t0 != null) return [p.t0, p.t1];
    const tz = this.tz();
    return [PeriodKit.midnight(p.start, tz), PeriodKit.midnight(PeriodKit.addDays(p.end, 1), tz)];
  }

  _periodLabel(p) {
    if (p.hours) return PeriodKit.PRESETS[p.preset][0];
    if (p.t0 != null) return PeriodKit.fmtMoments(p.t0, p.t1, this.tz());
    if (p.preset === "today" && p.start === this.today()) return "Today";
    if (p.preset === "yesterday") return "Yesterday";
    if (p.preset === "month") return PeriodKit.monthName(p.start);
    if (p.preset === "since") return `Since ${PeriodKit.dayMon(p.start)}`;
    return PeriodKit.fmtRange(p.start, p.end, this.today().slice(0, 4));
  }

  /** The comparison's days (days periods) or moments (hours), or null when there is none. */
  _cmpOf(cmp, p, c) {
    const kind = cmp.kind;
    if (kind === "none" || !kind) return null;
    const hours = p.hours || p.t0 != null;
    if (hours) {
      const [t0, t1] = this._window(p), len = t1 - t0;
      const back = (days) => ({ start: t0 - days * 86400, end: t1 - days * 86400, shiftDays: days });
      if (kind === "previous") return { start: t0 - len, end: t1 - len };
      if (kind === "lastyear") {
        const d = PeriodKit.dayIn(t1, this.tz());
        return back(c.yearDays || PeriodKit.daysIn(PeriodKit.yearBack(d), d) - 1);
      }
      if (kind === "custom" && cmp.start) return back(PeriodKit.daysIn(cmp.start, PeriodKit.dayIn(t1 - 1, this.tz())) - 1);
      if (kind === "before_module" && c.before) return { days: c.before };
      return null;
    }
    const n = PeriodKit.daysIn(p.start, p.end), A = PeriodKit.addDays;
    if (kind === "previous") return { days: [A(p.start, -n), A(p.start, -1)] };
    if (kind === "lastyear") return { days: c.yearDays ? [A(p.start, -c.yearDays), A(p.end, -c.yearDays)] : [PeriodKit.yearBack(p.start), PeriodKit.yearBack(p.end)] };
    if (kind === "custom" && cmp.start) return { days: [cmp.start, cmp.end] };
    if (kind === "before_module" && c.before) return { days: c.before };
    return null;
  }

  _cmpLabel(cmp, p, c) {
    const kind = cmp.kind || "none";
    if (kind === "custom") {
      const r = this._cmpOf(cmp, p, c);
      if (!r) return "Custom range";
      return r.days ? PeriodKit.fmtRange(...r.days, this.today().slice(0, 4)) : `Same hours on ${PeriodKit.dayMon(cmp.start)}`;
    }
    return PeriodKit.COMPARE[kind] || PeriodKit.COMPARE.previous;
  }

  /** What a picker shows, for the page's questions. */
  sel(key, cfg) {
    const s = this.state(key, cfg), c = this.cfg[key] || {}, p = s.period;
    const [start, end] = this._window(p);
    const allowed = c.compare || [];
    const kind = allowed.includes(s.cmp.kind) ? s.cmp.kind : "none";
    const r = kind === "none" ? null : this._cmpOf({ ...s.cmp, kind }, p, c);
    const tz = this.tz();
    const cmp = !r ? { kind: "none", label: PeriodKit.COMPARE.none, days: null, shiftDays: null, start: null, end: null }
      : { kind, label: this._cmpLabel({ ...s.cmp, kind }, p, c), days: r.days || null, shiftDays: r.shiftDays ?? null,
        start: r.days ? PeriodKit.midnight(r.days[0], tz) : r.start, end: r.days ? PeriodKit.midnight(PeriodKit.addDays(r.days[1], 1), tz) : r.end };
    return { preset: p.preset, label: this._periodLabel(p), rolling: !!p.hours, hours: p.hours || null,
      days: p.hours || p.t0 != null ? null : [p.start, p.end], start, end, cmp };
  }

  _changed(key) {
    const c = this.cfg[key];
    if (c?.onChange) c.onChange(this.sel(key));
  }

  // ---- clicks: pp-open (key|range|cmp), pp-close, pp-preset (key|preset), pp-day (key|iso),
  //      pp-month (key|±1), pp-apply (key), pp-step (key|±1) -------------------------------------

  click(act, v) {
    const i = v.indexOf("|");
    const key = i < 0 ? v : v.slice(0, i), arg = i < 0 ? "" : v.slice(i + 1);
    if (!this.cfg[key]) return;
    const o = this.open && this.open.key === key ? this.open : null, d = o?.draft;
    if (act === "pp-open") return this._openPanel(key, arg);
    if (act === "pp-close") { this.open = null; }
    else if (act === "pp-step") return this._step(key, Number(arg));
    else if (act === "pp-preset" && d) this._pickPreset(key, arg);
    else if (act === "pp-day" && d) this._pickDay(key, arg);
    else if (act === "pp-month" && d) d.month = PeriodKit.addMonths(d.month, Number(arg));
    else if (act === "pp-apply" && d) return this._apply(key);
    this.host.render();
  }

  _openPanel(key, which) {
    if (this.open && this.open.key === key && this.open.which === which) { this.open = null; this.host.render(); return; }
    const s = this.state(key), c = this.cfg[key], p = s.period, t = this.today();
    let draft;
    if (which === "range") {
      draft = p.hours ? { preset: p.preset, start: null, end: null, hours: p.hours }
        : p.t0 != null ? { preset: "custom", start: PeriodKit.dayIn(p.t0, this.tz()), end: PeriodKit.dayIn(p.t1 - 1, this.tz()) }
          : { preset: p.preset, start: p.start, end: p.end };
    } else {
      const kind = (c.compare || []).includes(s.cmp.kind) ? s.cmp.kind : "none";
      const r = this._cmpOf({ ...s.cmp, kind }, p, c);
      draft = { preset: kind, start: r?.days?.[0] || (kind === "custom" ? s.cmp.start : null) || null, end: r?.days?.[1] || (kind === "custom" ? s.cmp.end : null) || null };
    }
    draft.half = false;
    draft.month = (draft.end || t).slice(0, 8) + "01";
    this.open = { key, which, draft };
    this.host.render();
  }

  _single(key) {
    // A comparison for a period of hours is the same hours on another day: one day is picked.
    const p = this.state(key).period;
    return this.open?.which === "cmp" && (p.hours || p.t0 != null);
  }

  _pickPreset(key, k) {
    const d = this.open.draft, c = this.cfg[key], p = this.state(key).period;
    d.preset = k; d.half = false; d.hours = null;
    if (this.open.which === "range") {
      const r = this._periodOf(k, c);
      if (r?.hours) { d.hours = r.hours; d.start = d.end = null; }
      else if (r) { d.start = r.start; d.end = r.end; d.month = r.end.slice(0, 8) + "01"; }
    } else if (k === "none") {
      d.start = d.end = null;
    } else if (k !== "custom") {
      const r = this._cmpOf({ kind: k }, p, c);
      if (r?.days) { d.start = r.days[0]; d.end = r.days[1]; d.month = d.end.slice(0, 8) + "01"; }
      else if (r) { d.start = d.end = PeriodKit.dayIn(r.end - 1, this.tz()); d.month = d.end.slice(0, 8) + "01"; }
    }
  }

  _pickDay(key, iso) {
    const d = this.open.draft, c = this.cfg[key];
    if (this._single(key)) { d.start = d.end = iso; d.half = false; }
    else if (d.half && d.start) {
      let a = PeriodKit.minIso(d.start, iso), b = PeriodKit.maxIso(d.start, iso);
      if (c.maxDays && PeriodKit.daysIn(a, b) > c.maxDays) { if (iso < d.start) a = PeriodKit.addDays(b, -(c.maxDays - 1)); else b = PeriodKit.addDays(a, c.maxDays - 1); }
      d.start = a; d.end = b; d.half = false;
    } else { d.start = d.end = iso; d.half = true; }
    d.preset = "custom"; d.hours = null;
  }

  _apply(key) {
    const o = this.open, d = o.draft, s = this.state(key);
    if (o.which === "range") {
      if (d.hours) s.period = { preset: d.preset, hours: d.hours };
      else if (d.start) s.period = { preset: d.preset, start: d.start, end: d.end };
      else return;
    } else {
      if (d.preset === "custom" && !d.start) return;
      s.cmp = d.preset === "custom" ? { kind: "custom", start: d.start, end: d.end } : { kind: d.preset };
    }
    this.open = null;
    this._changed(key);
    this.host.render();
  }

  /** ‹ › a period's length earlier or later: a month by months, rolling hours to the hours before. */
  _step(key, dir) {
    const s = this.state(key), c = this.cfg[key], p = s.period, t = this.today();
    if (p.hours || p.t0 != null) {
      const [t0, t1] = this._window(p), len = t1 - t0, now = this.now();
      if (dir > 0 && t1 >= now) return;
      const a = t0 + dir * len, b = t1 + dir * len;
      // Back at now: the rolling preset it came from again.
      s.period = b >= now - 60 ? { preset: p.from || p.preset, hours: len / 3600 } : { preset: "moments", from: p.from || p.preset, t0: a, t1: b };
    } else {
      let start, end;
      if (p.start.endsWith("-01") && (p.end === PeriodKit.monthEnd(p.start) || p.preset === "month")) {
        start = PeriodKit.addMonths(p.start, dir);
        end = PeriodKit.minIso(PeriodKit.monthEnd(start), t);
      } else {
        const n = PeriodKit.daysIn(p.start, p.end);
        start = PeriodKit.addDays(p.start, dir * n);
        end = PeriodKit.addDays(p.end, dir * n);
      }
      if (start > t || (dir < 0 && c.first && end < c.first)) return;
      end = PeriodKit.minIso(end, t);
      const preset = (c.presets || []).filter((k) => !this._hours(k) && k !== "custom")
        .find((k) => { const r = this._periodOf(k, c); return r && r.start === start && r.end === end; }) || "custom";
      s.period = { preset, start, end };
    }
    this.open = null;
    this._changed(key);
    this.host.render();
  }

  // ---- drawing ------------------------------------------------------------------------------------

  /** The picker: ‹ period › and, when comparisons are offered, "vs" and the comparison. */
  bar(key, cfg) {
    const s = this.state(key, cfg), c = this.cfg[key], p = s.period, E = PeriodKit.esc;
    const o = this.open && this.open.key === key ? this.open.which : null;
    const t = this.today();
    const atEnd = p.hours || (p.t0 != null ? false : p.end >= t);
    const atStart = !p.hours && p.t0 == null && c.first && p.start <= c.first;
    const sel = this.sel(key);
    const cmp = (c.compare || []).length ? `<span class="pk-vs">vs</span>
      <div class="pk-group"><button type="button" class="pk-btn" data-act="pp-open" data-v="${E(key)}|cmp" aria-label="Compare with: ${E(sel.cmp.label)}" aria-haspopup="dialog" aria-expanded="${o === "cmp"}">${E(sel.cmp.label)}</button>${o === "cmp" ? this._panel(key) : ""}</div>` : "";
    return `<div class="pk-bar" data-pk="${E(key)}">
      <div class="pk-group"><button type="button" class="pk-nav" data-act="pp-step" data-v="${E(key)}|-1" aria-label="Previous period" ${atStart ? "disabled" : ""}>‹</button>
        <button type="button" class="pk-btn" data-act="pp-open" data-v="${E(key)}|range" aria-label="Period: ${E(sel.label)}" aria-haspopup="dialog" aria-expanded="${o === "range"}">${E(sel.label)}</button>
        <button type="button" class="pk-nav" data-act="pp-step" data-v="${E(key)}|1" aria-label="Next period" ${atEnd ? "disabled" : ""}>›</button>${o === "range" ? this._panel(key) : ""}</div>${cmp}</div>`;
  }

  _panel(key) {
    const o = this.open, d = o.draft, isCmp = o.which === "cmp", c = this.cfg[key], p = this.state(key).period;
    const t = this.today(), tz = this.tz(), E = PeriodKit.esc, K = E(key);
    const first = c.first || null;
    const thisYear = t.slice(0, 4);
    const fr = (a, b) => PeriodKit.fmtRange(a, b, thisYear);
    let presets;
    if (isCmp) {
      presets = (c.compare || []).map((k) => {
        if (k === "none") return [k, "Nothing", "this period only"];
        if (k === "custom") return [k, "Custom range", this._single(key) ? "the same hours on a day you pick" : "pick on the calendar"];
        const r = this._cmpOf({ kind: k }, p, c);
        if (k === "before_module") return [k, "Before this module", r ? `${fr(...r.days)} · estimated` : "this module has not taken over yet", !r];
        const early = r && first && (r.days ? r.days[0] : PeriodKit.dayIn(r.start, tz)) < first;
        const what = !r ? "" : r.days ? fr(...r.days) : PeriodKit.fmtMoments(r.start, r.end, tz);
        if (k === "lastyear") return [k, "Same period last year", early || !r ? "not enough data yet" : what, early || !r];
        return [k, "Previous period", `${what} · same length`];
      });
    } else {
      presets = (c.presets || []).map((k) => {
        const label = PeriodKit.PRESETS[k]?.[0] || k;
        if (k === "custom") return [k, label, "pick on the calendar"];
        const r = this._periodOf(k, c);
        if (!r) return [k, label, "this module has not taken over yet", true];
        if (r.hours) return [k, label, "up to now"];
        const meta = k === "since" ? `from ${PeriodKit.dayMon(r.start)}` : k === "lastmonth" ? PeriodKit.monthName(r.start) : fr(r.start, r.end);
        return [k, label, meta];
      });
    }
    const title = isCmp ? "Compare with" : "Show";
    const presetHtml = presets.map(([k, label, meta, dis]) =>
      `<button type="button" class="${d.preset === k ? "on" : ""}" data-act="pp-preset" data-v="${K}|${k}" ${dis ? "disabled" : ""}><span>${E(label)}</span><span class="meta">${E(meta)}</span></button>`).join("");

    // While a range is half picked, days that would make it longer than maxDays are off.
    const far = (iso) => c.maxDays && d.half && d.start && PeriodKit.daysIn(PeriodKit.minIso(iso, d.start), PeriodKit.maxIso(iso, d.start)) > c.maxDays;
    // The same hours on another day: the day these hours end on, or a later one, is not another day.
    const lastDay = this._single(key) ? PeriodKit.dayIn(this._window(p)[1] - 1, tz) : null;
    const month = (m, cls, navPrev, navNext) => {
      const offset = (PeriodKit.dOf(m).getDay() + 6) % 7, last = PeriodKit.monthEnd(m);
      const cells = [];
      for (let i = 0; i < offset; i++) cells.push(`<span class="blank"></span>`);
      for (let iso = m; iso <= last; iso = PeriodKit.addDays(iso, 1)) {
        const off = iso > t || (first && iso < first) || far(iso) || (lastDay && iso >= lastDay);
        let mark = "";
        if (!off && d.start && iso >= d.start && iso <= d.end) mark = iso === d.start || iso === d.end ? "end" : "in";
        cells.push(`<button type="button" class="${mark}${iso === t ? " today" : ""}" data-act="pp-day" data-v="${K}|${iso}" aria-label="${E(PeriodKit.dayMon(iso))}" ${off ? "disabled" : ""}>${PeriodKit.dOf(iso).getDate()}</button>`);
      }
      const back = `<button type="button" data-act="pp-month" data-v="${K}|-1" aria-label="Earlier month" ${!navPrev ? "disabled" : ""}>‹</button>`;
      const fwd = `<button type="button" data-act="pp-month" data-v="${K}|1" aria-label="Later month" ${!navNext ? "disabled" : ""}>›</button>`;
      return `<div class="pk-month${cls}"><div class="pk-mh">${back}<span>${E(PeriodKit.monthName(m, true))}</span>${fwd}</div><div class="pk-grid">${
        ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((w) => `<span class="dow">${w}</span>`).join("")}${cells.join("")}</div></div>`;
    };
    // Two months, ending at the one in view; on a phone only the later one shows.
    const firstMonth = first ? first.slice(0, 8) + "01" : null, thisMonth = t.slice(0, 8) + "01";
    const later = PeriodKit.minIso(d.month, thisMonth), earlier = PeriodKit.addMonths(later, -1);
    const canBack = (m) => !firstMonth || PeriodKit.addMonths(m, -1) >= firstMonth;
    const months = month(earlier, " first", canBack(earlier), false) + month(later, " second", canBack(later) || canBack(earlier), later < thisMonth);

    let selText;
    if (isCmp && d.preset === "none") selText = "No comparison";
    else if (!isCmp && d.hours) selText = `${PeriodKit.PRESETS[d.preset][0]} · up to now`;
    else if (this._single(key) && (d.start || d.preset !== "custom")) {
      const r = this._cmpOf(d.preset === "custom" ? { kind: "custom", start: d.start } : { kind: d.preset }, p, c);
      selText = !r ? "No comparison" : r.days ? `${fr(...r.days)} · ${PeriodKit.daysIn(...r.days)} days`
        : `${PeriodKit.fmtMoments(r.start, r.end, tz)} · ${d.preset === "previous" ? "same length" : "the same hours"}`;
    } else if (!d.start) selText = isCmp && !this._single(key) ? "No comparison" : "Tap a day";
    else if (d.half) selText = `${PeriodKit.dayMon(d.start)} · tap another day for a range`;
    else { const n = PeriodKit.daysIn(d.start, d.end); selText = `${fr(d.start, d.end)} · ${n} ${n === 1 ? "day" : "days"}`; }
    const note = c.note && d.start && !(isCmp && d.preset === "none") ? c.note(d, isCmp) || "" : "";
    const ready = isCmp ? d.preset !== "custom" || !!d.start : !!(d.hours || d.start);
    return `<div class="pk-scrim" data-act="pp-close" data-v="${K}"></div><div class="pk-panel${isCmp ? " cmp" : ""}" role="dialog" aria-label="${title}">
      <div class="pk-presets"><div class="pk-title">${title}</div>${presetHtml}</div>
      <div class="pk-cals"><div class="pk-months">${months}</div>
        <div class="pk-foot"><span class="pk-sel">${E(selText + note)}</span><button type="button" class="pk-act quiet" data-act="pp-close" data-v="${K}">Cancel</button><button type="button" class="pk-act primary" data-act="pp-apply" data-v="${K}" ${ready ? "" : "disabled"}>Apply</button></div></div></div>`;
  }

  /** After a render: an open panel is moved left until it sits on the screen (the phone sheet is full width). */
  place(root) {
    const vw = window.innerWidth || document.documentElement.clientWidth;
    for (const panel of root.querySelectorAll(".pk-panel")) {
      panel.style.transform = "";
      if (getComputedStyle(panel).position === "fixed") continue;
      const box = panel.getBoundingClientRect();
      const over = box.right - (vw - 16);
      const shift = over > 0 ? Math.max(over, 0) : 0;
      const left = box.left - shift;
      const fix = left < 16 ? shift - (16 - left) : shift;
      if (fix > 0) panel.style.transform = `translateX(-${Math.ceil(fix)}px)`;
    }
  }
}
// ===================================================== end of the Period picker kit ===============


// =================================================================================================
// Links kit — the Linked modules section, the same on the Boiler, Underfloor heating and Room
// Thermostat pages (canvas v67, prop `links`). Self-contained, copied whole between the three pages:
// add LK_STYLES to the page's styles, make one `new LinksKit({ self, ws, link, unlink, render })`,
// call `kit.watch(shown)` on every render (it loads `<domain>/links` while shown, every 10 s), draw
// `kit.html()` where the section goes, and send it every click whose data-act starts with "lk-".
// =================================================================================================
const LK_STYLES = `
.sl.lk-sl{gap:10px;height:auto;min-height:20px;overflow:visible;flex-wrap:wrap;white-space:normal}
.lk-iw{position:relative;display:inline-flex;align-items:center;letter-spacing:0;text-transform:none}
.lk-i{width:20px;height:20px;padding:0;border-radius:50%;border:1px solid var(--line);background:transparent;color:var(--muted);font:600 12px/1 Barlow,sans-serif;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;position:relative}
.lk-i::before{content:'';position:absolute;inset:-12px}
.lk-i:hover,.lk-i[aria-expanded="true"]{border-color:var(--accent);color:var(--accent-ink)}
.lk-i:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.lk-pop{position:absolute;top:calc(100% + 8px);left:-8px;z-index:30;width:max-content;max-width:min(320px,calc(100vw - 32px));background:var(--raised);border:1px solid var(--line);border-radius:2px;padding:12px 14px;display:flex;flex-direction:column;gap:6px;font:400 13px/1.45 Barlow,sans-serif;color:var(--ink);white-space:normal;text-align:left;box-shadow:0 8px 24px rgba(0,0,0,.35)}
.lk-pop b{font-weight:600}
.lk-row{display:flex;flex-direction:column;gap:10px;padding:16px 20px}
.lk-row + .lk-row{border-top:1px solid var(--line)}
.lk-head{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px}
.lk-head .spacer{flex:1}
.lk-name{font:600 15px/1.2 Barlow}
.lk-pill{min-width:0}
.lk-sec{display:inline-flex;align-items:center;gap:6px;font:400 12px/1 Barlow;color:var(--muted)}
.lk-sec i{width:9px;height:7px;border:1.5px solid var(--ok);border-radius:1px;position:relative;margin-top:4px}
.lk-sec i::before{content:'';position:absolute;left:50%;transform:translateX(-50%);top:-6px;width:5px;height:5px;border:1.5px solid var(--ok);border-bottom:0;border-radius:3px 3px 0 0}
.lk-flows{display:flex;flex-direction:column;gap:6px}
.lk-flows.off{opacity:.6}
.lk-flow{display:grid;grid-template-columns:170px minmax(0,1fr);gap:12px;font:400 14px/1.45 Barlow;color:var(--ink)}
.lk-dir{font:600 12px/1.6 Barlow;color:var(--muted)}
.lk-note{font:400 13px/1.45 Barlow;color:var(--pending)}
.lk-tip{font:400 12px/1.4 Barlow;color:var(--muted)}
.lk-facts{display:flex;flex-wrap:wrap;gap:4px 16px;font:400 12px/1.4 Barlow;color:var(--muted)}
.lk-facts span + span::before{content:'·';margin-right:16px;margin-left:-8px;color:var(--disabled)}
.lk-confirm{display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;padding:12px 14px;background:var(--wash);box-shadow:inset 3px 0 0 var(--accent)}
.lk-ct{flex:1 1 280px;display:flex;flex-direction:column;gap:4px;font:400 13px/1.45 Barlow;color:var(--ink)}
.lk-ct b{font-weight:600;font-size:14px}
.lk-cb{display:flex;gap:8px;margin-left:auto}
.btn.lk-unlink{background:transparent;border-color:var(--danger);color:var(--danger)}
@container page (max-width:760px){
 .lk-row{padding:14px 16px}
 /* The (i) ends the heading on a phone: the popover opens leftwards, so it stays on screen
    (the canvas opens it rightwards, past the screen edge). */
 .lk-pop{left:auto;right:-8px}
 .lk-head > .btn{margin-left:auto}
 .lk-flow{grid-template-columns:minmax(0,1fr);gap:2px}
 .lk-facts span + span::before{display:none}
 .lk-facts{flex-direction:column}
}
`;

const LK_DOMAINS = { rt: "room_thermostat", boiler: "ebus_boiler", ufh: "underfloor_heating" };
const LK_KEYS = { room_thermostat: "rt", ebus_boiler: "boiler", underfloor_heating: "ufh" };
const LK_NAMES = { rt: "Room Thermostat", boiler: "Boiler", ufh: "Underfloor heating" };
// What flows, per direction: LK_FLOW[from][to]. Wording from the canvas, verbatim.
const LK_FLOW = {
  rt: { boiler: "Rooms that want heat ask the Boiler for it every minute. The Boiler picks the flow temperature; the warmest request wins.",
    ufh: "Rooms heated by the floor tell Underfloor heating when they want heat; it opens their loops." },
  boiler: { rt: "The Boiler reports its state and the flow it is sending, so each room can show whether heat is on its way.",
    ufh: "The Boiler reports its flow and burner state, so Underfloor heating can check the floor got warm water." },
  ufh: { rt: "Underfloor heating reports which loops are open and how warm the floor water is, room by room.",
    boiler: "While any loop is open, Underfloor heating asks the Boiler for the floor’s water temperature." },
};
// How the receiving side treats requests (shown on the receiving page).
const LK_RECV = {
  boiler: { rt: "Room Thermostat’s rooms ask for heat. Requests stop counting after 10 min without a renewal.",
    ufh: "Underfloor heating asks for floor water while loops are open. Requests stop counting after 10 min without a renewal." },
  ufh: { rt: "Room Thermostat tells each loop’s areas when they want heat. With no news for 10 min a loop counts as no demand and closes." },
};
const LK_UNLINK = {
  "rt-boiler": "Rooms will stop asking the Boiler for heat. The boiler then runs on its own settings.",
  "rt-ufh": "Rooms will stop telling Underfloor heating when they want heat. Its loops then stay as you set them on its page.",
  "boiler-rt": "Room Thermostat’s rooms will stop asking for heat. The boiler then runs on its own settings unless Underfloor heating asks.",
  "boiler-ufh": "Underfloor heating will stop asking for floor water. The floor then only gets heat when something else makes the boiler run.",
  "ufh-rt": "Rooms will stop opening and closing loops. Loops then stay as you set them on this page; the supply guard still applies.",
  "ufh-boiler": "The floor will stop asking the Boiler for water. Loops can still open, but the boiler only runs when something else asks.",
};
const LK_INFO = "Modules talk to each other only through Home Assistant, never directly. Only a Home Assistant admin can link or unlink them. Every request has to be renewed; one that is not renewed within 10 minutes stops counting. The module that receives a request always applies its own safety limits, whatever it is asked.";
const lkEsc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

class LinksKit {
  /** self: "rt" | "boiler" | "ufh"; ws(msg) → Promise (throws on error); link(domain), unlink(domain) → Promise. */
  constructor({ self, ws, link, unlink, render }) {
    Object.assign(this, { self, ws, link, unlink, render });
    this.data = null;
    this.info = false;
    this.confirm = null; // the domain whose Unlink is being confirmed
    this.busy = null;
    this.err = {};
    this._timer = null;
  }

  /** Loads while shown, again every 10 s for the ages; stops when hidden. Cheap to call on every render. */
  watch(shown) {
    if (shown && !this._timer) {
      this.load();
      this._timer = setInterval(() => this.load(), 10000);
    } else if (!shown && this._timer) {
      clearInterval(this._timer);
      this._timer = null;
      this.info = false;
      this.confirm = null;
    }
  }

  stop() { this.watch(false); }

  async load() {
    try {
      this.data = await this.ws({ type: `${LK_DOMAINS[this.self]}/links` });
      this.err.load = null;
    } catch (err) {
      this.err.load = err?.message || String(err);
    }
    this.render();
  }

  static ago(at, now) {
    const s = Math.max(0, Math.round(now - at));
    return s < 60 ? `${s} s ago` : s < 3600 ? `${Math.floor(s / 60)} min ago` : `${Math.floor(s / 3600)} h ago`;
  }

  /** What came across the link lately, in the pair's words (the same on both of its pages). */
  facts(o, m, now) {
    const f = m.facts || {};
    const pair = [this.self, o].sort().join("-");
    const n = f.count ?? 0;
    if (pair === "boiler-rt") {
      return `${f.at ? "Last request " + LinksKit.ago(f.at, now) : "No request yet"} · ${n ? `${n} ${n === 1 ? "room" : "rooms"} asking` : "no rooms asking"}`;
    }
    if (pair === "rt-ufh") {
      return `${f.at ? "Last update " + LinksKit.ago(f.at, now) : "No update yet"} · ${n ? `${n} ${n === 1 ? "area wants" : "areas want"} heat` : "no areas want heat"}`;
    }
    return `${f.at ? "Last request " + LinksKit.ago(f.at, now) : "No request yet"} · ${typeof f.flow === "number" ? `asking ${Math.round(f.flow)} °C` : "not asking now"}`;
  }

  html() {
    const self = this.self;
    const head = `<div class="sl lk-sl">Linked modules <span class="est">— what each module sends and receives</span><span class="lk-iw"><button type="button" class="lk-i" aria-label="How linking works" aria-expanded="${this.info}" data-act="lk-info">i</button>${this.info
      ? `<div class="dd-scrim" data-act="lk-info-close"></div><div class="lk-pop" role="dialog"><b>How linking works</b><span>${LK_INFO}</span></div>` : ""}</span></div>`;
    if (!this.data) {
      return `<section>${head}<div class="band"><div class="lk-row"><div class="${this.err.load ? "lk-note" : "lk-dir"}">${lkEsc(this.err.load || "Loading…")}</div></div></div></section>`;
    }
    const now = Date.now() / 1000;
    const rows = this.data.modules.map((m) => {
      const o = LK_KEYS[m.domain];
      if (!o) return "";
      const status = m.state;
      const linked = status === "linked";
      const confirm = this.confirm === m.domain && linked;
      const pill = { linked: "Linked", none: "Not linked", missing: "Not installed", update: "Update needed" }[status];
      const pillCls = "status " + (linked ? "online" : status === "update" ? "waiting" : "offline") + " lk-pill";
      const note = status === "none" ? "Not linked: nothing flows between the two. Link them to start."
        : status === "missing" ? `${LK_NAMES[o]} is not installed in Home Assistant. Install it from HACS, then link it here.`
        : status === "update" ? `Needs ${LK_NAMES[o]} ${m.needs} or newer (installed: ${m.version}). Nothing flows until it is updated.` : "";
      const flows = status === "missing" ? "" : `<div class="lk-flows${linked ? "" : " off"}">${[
        ["To " + LK_NAMES[o], LK_FLOW[self][o]],
        ["From " + LK_NAMES[o], (LK_RECV[self] && LK_RECV[self][o]) || LK_FLOW[o][self]],
      ].map(([dir, text]) => `<div class="lk-flow"><span class="lk-dir">${dir}</span><span>${text}</span></div>`).join("")}</div>`;
      const busy = this.busy === m.domain;
      const act = linked ? ["Unlink", "btn sm quiet", "lk-ask"] : status === "none" ? [busy ? "Linking…" : "Link", "btn sm", "lk-link"]
        : [status === "missing" ? "How to install" : "Update in HACS", "btn sm", "lk-hacs"];
      const facts = linked ? `<div class="lk-facts"><span>${lkEsc(this.facts(o, m, now))}</span><span>${LK_NAMES[self]} ${lkEsc(this.data.version)} · ${LK_NAMES[o]} ${lkEsc(m.version)}</span></div>` : "";
      // Older than it could be, though everything flows: what updating it adds.
      const tip = linked && m.newer ? `<div class="lk-tip">${LK_NAMES[o]} ${lkEsc(m.newer.version)} or newer adds ${lkEsc(m.newer.what)}.</div>` : "";
      const err = this.err[m.domain] ? `<div class="lk-note" role="alert">${lkEsc(this.err[m.domain])}</div>` : "";
      const title = `Unlink ${LK_NAMES[o]}?`;
      return `<div class="lk-row" data-lk="${m.domain}">
        <div class="lk-head"><span class="lk-name">${LK_NAMES[o]}</span><span class="${pillCls}">${pill}</span>${linked
          ? `<span class="lk-sec"><i aria-hidden="true"></i>Only admins can change this link</span>` : ""}<span class="spacer"></span>${confirm ? ""
          : `<button class="${act[1]}" data-act="${act[2]}" data-v="${m.domain}"${busy ? " disabled" : ""}>${act[0]}</button>`}</div>
        ${flows}${note ? `<div class="lk-note">${lkEsc(note)}</div>` : ""}${tip}${facts}${err}
        ${confirm ? `<div class="lk-confirm" role="alertdialog" aria-label="${title}"><div class="lk-ct"><b>${title}</b><span>${LK_UNLINK[self + "-" + o]}</span></div>
          <div class="lk-cb"><button class="btn sm quiet" data-act="lk-keep" data-v="${m.domain}">Keep linked</button><button class="btn sm lk-unlink" data-act="lk-unlink" data-v="${m.domain}"${busy ? " disabled" : ""}>Unlink</button></div></div>` : ""}
      </div>`;
    }).join("");
    return `<section>${head}<div class="band">${rows}</div></section>`;
  }

  async click(act, v) {
    if (act === "lk-info") this.info = !this.info;
    else if (act === "lk-info-close") this.info = false;
    else if (act === "lk-ask") { this.confirm = v; this.err[v] = null; }
    else if (act === "lk-keep") this.confirm = null;
    else if (act === "lk-hacs") {
      // HACS is where every module is installed and updated.
      history.pushState(null, "", "/hacs/dashboard");
      window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
      return;
    } else if (act === "lk-link" || act === "lk-unlink") {
      this.busy = v;
      this.err[v] = null;
      this.render();
      try {
        await (act === "lk-link" ? this.link(v) : this.unlink(v));
        this.confirm = null;
      } catch (err) {
        this.err[v] = err?.message || String(err);
      }
      this.busy = null;
      await this.load();
      return;
    }
    this.render();
  }
}

class EbusBoilerPage extends HTMLElement {
  constructor() {
    super();
    this._root = this.attachShadow({ mode: "open" });
    this._s = { tab: tabFromHash() || "Now", openInfo: null, openDd: null, ref: "status" };
    // The Chart kit keeps what each chart shows (zoom, the moment read, hidden series) across redraws.
    this._ck = new ChartKit({ render: () => this._render() });
    // The Period picker kit keeps each picker's period and comparison: History ("hist") and Now ("now").
    this._pk = new PeriodKit({ render: () => this._render(), tz: () => this._hass?.config?.time_zone });
    // The Links kit: Settings · Linked modules.
    this._lk = new LinksKit({ self: "boiler", render: () => this._render(), ws: (msg) => this._hass.callWS(msg),
      link: (domain) => this._hass.callWS({ type: "ebus_boiler/link", domain }),
      unlink: (domain) => this._hass.callWS({ type: "ebus_boiler/unlink", domain }) });
    this._data = null;
    this._history = null;
    this._settings = null;
    this._draft = null;
    this._codes = null;
    this._error = null;
    this._root.addEventListener("click", (e) => {
      // A drag ends on whatever is under the finger; that is not a tap (the kit's own columns check too).
      if (Date.now() - this._ck.dragEnd < 400 && e.target.closest("[data-ck]")) { e.preventDefault(); return; }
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
    this._root.addEventListener("pointerdown", (e) => { if (e.target.closest(".sb")) this._holdStart(e); else this._ck.down(e); });
    for (const ev of ["pointerup", "pointercancel", "pointerleave"]) this._root.addEventListener(ev, () => this._holdStop());
    this._onHash = () => { const t = tabFromHash(); if (t && t !== this._s.tab) this._set({ tab: t }); };
    this._fieldErr = null;
    this._root.addEventListener("pointermove", (e) => this._ck.move(e));
    this._root.addEventListener("pointerup", (e) => this._ck.up(e));
    this._root.addEventListener("pointercancel", (e) => this._ck.up(e));
    this._root.addEventListener("wheel", (e) => this._ck.wheel(e), { passive: false });
    this._root.addEventListener("dblclick", (e) => this._ck.dbl(e));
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
    this._lk.stop();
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
    if (this._s.tab === "History") this._loadHistory(); // opened on #history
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
    if (patch.tab === "History") this._loadHistory();
    if (patch.tab === "Settings") this._draft = this._settings ? JSON.parse(JSON.stringify(this._settings)) : null;
    this._render();
  }

  /** History's picker: Show and Compare with, as the Period picker kit draws them. */
  _histCfg() {
    const tk = this._takeoverIso();
    return {
      presets: ["today", "yesterday", "last7", "last30", "month", "lastmonth", "since", "custom"], initial: "last7",
      compare: ["previous", "before_module", "lastyear", "custom", "none"],
      first: this._history?.first_day || null, since: tk, before: tk ? ["2026-10-17", addDays(tk, -1)] : null,
      note: (d, isCmp) => {
        if (!isCmp || !d.start || d.half) return "";
        if (d.preset === "before_module") return ", estimated from once-a-minute readings";
        return tk && d.start < tk ? (d.end < tk ? ", estimated" : ", partly estimated") : ", measured by this module";
      },
      onChange: () => { this._ck.reset("day"); this._ck.reset("days"); this._hchart = null; this._loadHistory(); },
    };
  }

  _hist() { return this._pk.sel("hist", this._histCfg()); }

  /** A comparison as ebus_boiler/history and ebus_boiler/chart take it: last year and custom are days. */
  static _cmpMsg(cmp) {
    if (cmp.kind === "none") return { compare: "none" };
    if (cmp.days && (cmp.kind === "custom" || cmp.kind === "lastyear")) return { compare: "custom", compare_start: cmp.days[0], compare_end: cmp.days[1] };
    return { compare: cmp.kind };
  }

  async _loadHistory() {
    try {
      const p = this._hist();
      this._history = await this._hass.callWS({ type: "ebus_boiler/history", start: p.days[0], end: p.days[1], ...EbusBoilerPage._cmpMsg(p.cmp) });
    } catch (err) {
      this._error = errText(err);
    }
    this._render();
    this._loadChart();
  }

  async _loadChart() {
    const p = this._hist();
    const msg = { type: "ebus_boiler/chart", start: p.days[0], end: p.days[1], ...EbusBoilerPage._cmpMsg(p.cmp) };
    const want = JSON.stringify(msg);
    if (this._chartFor === want && this._hchart && !this._hchart.error) return;
    this._chartFor = want;
    try {
      const res = await this._hass.callWS(msg);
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

  // ---- events ---------------------------------------------------------

  _click(e) {
    const el = e.target.closest("[data-act]");
    if (!el) return;
    const act = el.dataset.act;
    const v = el.dataset.v;
    if (act.startsWith("ck-")) { this._ck.click(act, v); return; }
    if (act.startsWith("pp-")) { this._pk.click(act, v); return; }
    if (act.startsWith("lk-")) { this._lk.click(act, v); return; }
    if (act === "ha-menu") { this.dispatchEvent(new Event("hass-toggle-menu", { bubbles: true, composed: true })); return; }
    if (act === "tab") this._set({ tab: v, openInfo: null });
    else if (act === "info") {
      // A tap on an (i) the mouse already opened keeps it open.
      if (this._hoverInfo === v) { this._hoverInfo = null; this._render(); }
      else this._set({ openInfo: this._s.openInfo === v ? null : v });
    }
    else if (act === "close") this._set({ openInfo: null });
    else if (act === "dd") this._set({ openDd: this._s.openDd === v ? null : v, openInfo: null });
    else if (act === "dd-close") this._set({ openDd: null });
    else if (act === "link") this._ws({ type: "ebus_boiler/link", domain: v });
    else if (act === "unlink") this._ws({ type: "ebus_boiler/unlink", domain: v });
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
    // On a phone the bar sits at the bottom of the screen and is there only when it has something
    // to say: a change, a fresh ✓ or a problem. On a desk it stays in the header as it always was.
    const idle = !n && !saved && !fe;
    // The page keeps room under its last row while the bar is up; _render reads this for .bp.
    this._saveRoom = !idle;
    return `<div class="save-bar${idle ? " idle" : ""}">${state}<button class="btn quiet" id="revert-btn" data-act="revert"${off}>Revert</button><button class="btn primary" id="save-btn" data-act="save"${off}>Save</button></div>`;
  }

  _refreshSaveBar() {
    // While typing: patch the count and the buttons only, so the focused field is left alone.
    const st = this._root.getElementById("save-state");
    if (!st || this._fieldErr) return;
    const n = this._dirty();
    st.textContent = n ? `${n} unsaved change${n === 1 ? "" : "s"}` : "No unsaved changes";
    st.className = "save-state" + (n ? " dirty" : "");
    for (const id of ["revert-btn", "save-btn"]) { const b = this._root.getElementById(id); if (b) b.disabled = !n; }
    // Typing a change brings the phone's bottom bar up, and typing it back out puts the bar away:
    // this path never re-renders, so the bar would otherwise stay as the last render left it.
    st.closest(".save-bar")?.classList.toggle("idle", !n);
    st.closest(".bp")?.classList.toggle("save-room", !!n);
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
    this._lk.watch(tab === "Settings" && !!this._hass);
    const body = !this._data && !this._error
      ? `<main><div class="empty">Connecting to the boiler…</div></main>`
      : tab === "Now" ? this._now() : tab === "History" ? this._historyTab() : this._settingsTab();
    // The header and the tabs travel together, so on a phone they can stay at the top as one. The
    // header is drawn first: its save bar says whether the page needs room for it at the bottom.
    this._saveRoom = false;
    const chrome = `<div class="chrome">${this._appbar()}${this._tabs()}</div>`;
    const html = `<style>${STYLES}${CK_STYLES}${PK_STYLES}${LK_STYLES}</style><div class="bp${this._saveRoom ? " save-room" : ""}">${chrome}${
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
    this._pk.place(this._root);
  }

  _appbar() {
    const state = this._data?.control?.state || "own_settings";
    const [pill, cls] = CONTROL[state];
    const right = this._s.tab === "Settings"
      ? this._saveBar()
      : `<span class="small hide-sm">Protherm Jaguar Condens 18/24</span><span class="id" title="ebusd · bai">bai · 08</span>`;
    const explain = [state, ...Object.keys(CONTROL_EXPLAIN).filter((k) => k !== state)].map((k) => CONTROL_EXPLAIN[k]).join("\n\n");
    // ☰ shows only on a phone, where Home Assistant hides its own header and this is the way to its menu.
    return `<div class="appbar"><button type="button" class="bar-icon" data-act="ha-menu" aria-label="Open Home Assistant menu">${BAR_ICONS.menu}</button><span class="mark"></span><div class="appname">Boiler</div><span class="${cls}">${pill}</span>${this._info("control", "Control", explain)}<span class="spacer"></span>${right}</div>`;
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

    sections.push(`<section><div class="sl">${this._nowTitle()}</div><div class="band">${this._nowChart(d)}</div></section>`);

    return `<main>${sections.join("")}</main>`;
  }

  // ---- charts: every chart is the shared Chart kit (above), as on Room Thermostat ---------------

  /** A small drop-down: [key, label] options; picks arrive as dd-pick "<key>:<option>". */
  _dd(key, opts, value, { aria = "", disabled = false } = {}) {
    const open = this._s.openDd === key && !disabled;
    const cur = opts.find(([k]) => k === value) || opts[0];
    return `<div class="dd${open ? " open" : ""}${disabled ? " disabled" : ""}"><button type="button" class="dd-btn" data-act="dd" data-v="${esc(key)}" aria-label="${esc(aria)}" aria-haspopup="listbox" aria-expanded="${open}"${disabled ? " disabled" : ""}>${esc(cur[1])}</button>${
      open ? `<div class="dd-scrim" data-act="dd-close"></div><div class="dd-menu r" role="listbox">${opts.map(([k, label]) =>
        `<div class="dd-opt${k === cur[0] ? " on" : ""}" role="option" aria-selected="${k === cur[0]}" data-act="dd-pick" data-v="${esc(key)}:${esc(k)}">${esc(label)}</div>`).join("")}</div>` : ""}</div>`;
  }

  /** Today in Home Assistant's time zone, as YYYY-MM-DD: custom days are Home Assistant's days. */
  _today() { return isoDayIn(new Date(), this._hass?.config?.time_zone); }

  // ---- Now · the last hours: 6 h / 24 h from the live minutes, or Custom days from the recorder --

  /** Now's picker: the last hours from the live minutes, or days from the recorder. */
  _nowCfg() {
    return {
      presets: ["h6", "h24", "today", "yesterday", "last7", "custom"], initial: "h6",
      compare: ["previous", "lastyear", "custom", "none"],
      onChange: () => { this._ck.reset("now"); this._render(); },
    };
  }

  _nowSel() { return this._pk.sel("now", this._nowCfg()); }

  /** A comparison for a window of hours: the one before, or the same hours a number of days before. */
  _hoursCmp(sel) {
    const c = sel.cmp;
    if (c.kind === "none") return {};
    if (c.kind === "previous") return { compare: "previous" };
    if (c.shiftDays === 1) return { compare: "day" };
    if (c.shiftDays === 7) return { compare: "week" };
    const day = isoDayIn(new Date((sel.end - c.shiftDays * 86400 - 1) * 1000), this._hass?.config?.time_zone);
    return { compare: "custom", compare_start: day, compare_end: day };
  }

  async _ask(slot, key, msgs) {
    if (this._asking?.[slot] === key) return;
    (this._asking ||= {})[slot] = key;
    let ans;
    try { ans = { key, at: Date.now(), res: await Promise.all(msgs.map((m) => this._hass.callWS(m))) }; }
    catch (err) { ans = { key, at: Date.now(), error: errText(err) }; }
    if (this._asking[slot] === key) { this._asking[slot] = null; this[slot] = ans; this._render(); }
  }

  _nowChart(d) {
    const sel = this._nowSel();
    const controls = this._pk.bar("now", this._nowCfg());
    const shell = (text) => `<div class="chart"><div class="ck"><div class="ck-top"><span class="small">${esc(text)}</span><div class="ck-ctl">${controls}</div></div></div></div>`;
    const cmpOf = (res) => (res?.compare ? { points: res.compare.points, shift: res.start - res.compare.start, start: res.compare.start } : null);
    if (!sel.rolling) {
      // Days, or hours stepped back from now: asked from the recorder.
      const days = sel.days || [isoDayIn(new Date(sel.start * 1000), this._hass?.config?.time_zone), isoDayIn(new Date((sel.end - 1) * 1000), this._hass?.config?.time_zone)];
      const msg = sel.days ? { type: "ebus_boiler/chart", start: days[0], end: days[1], ...EbusBoilerPage._cmpMsg(sel.cmp) }
        : { type: "ebus_boiler/chart", start: sel.start, end: sel.end, ...this._hoursCmp(sel) };
      if (sel.days && sel.cmp.kind === "none") delete msg.compare;
      const key = JSON.stringify(msg);
      const a = this._nowAns;
      if (!a || a.key !== key) {
        this._ask("_nowAns", key, [msg, { type: "ebus_boiler/history", start: days[0], end: days[1], compare: "none" }]);
        if (!a) return shell("Reading the recorder…");
      }
      if (a.error) return shell(`The chart could not be loaded: ${a.error}`);
      const [res, hist] = a.res;
      const log = (hist?.log || []).filter((e) => sel.days || (e.t >= res.start && e.t <= res.end));
      return this._tempChart("now", { points: res.points, step: res.step, start: res.start, end: res.end, log,
        cmp: sel.cmp.kind !== "none" ? cmpOf(res) : null,
        controls, empty: "No readings recorded for these days. Home Assistant keeps raw readings for its recorder's retention, about 10–30 days.",
        reset: "Show the whole range" });
    }
    const end = Date.now() / 1000, start = end - sel.hours * 3600;
    let cmp = null;
    if (sel.cmp.kind !== "none") {
      const ask = this._hoursCmp(sel), key = `${sel.hours}:${JSON.stringify(ask)}`;
      const c = this._nowCmpAns;
      // The earlier window slides with now; it is asked again every few minutes.
      if (!c || c.key !== key || Date.now() - c.at > 300000) {
        this._ask("_nowCmpAns", key, [{ type: "ebus_boiler/chart", start: Math.floor(start), end: Math.ceil(end), ...ask }]);
      }
      const r = c && c.key === key && !c.error ? c.res[0] : null;
      cmp = cmpOf(r);
    }
    return this._tempChart("now", { points: (d.chart || []).filter((p) => p.t > start - 60), step: 1, start, end, log: d.log, cmp, controls, live: true });
  }

  _nowTitle() {
    const sel = this._nowSel();
    const name = sel.rolling ? `Last ${sel.hours} hours` : sel.label;
    const cmp = sel.cmp.kind !== "none" ? sel.cmp.label : "";
    return `${esc(name)}${cmp ? `<span class="est">faint lines: ${esc(cmp.toLowerCase())}</span>` : ""}`;
  }

  // ---- the boiler-water chart (canvas "bchart"): Now and History, one point a minute or coarser ---

  /**
   * src: points [{t, flow, ret, set, mod, status, fsup, fret}] (t = end of the minute or bucket),
   *   step (minutes a point), start, end (seconds), log, cmp {points, shift} (the earlier window,
   *   on the same buckets, moved forward by shift), controls, empty, reset, live (Now's 6 h / 24 h).
   */
  _tempChart(key, src) {
    const half = (src.step || 1) * 30;
    const P = (src.points || []).map((p) => ({ ...p, tc: p.t - half })).sort((a, b) => a.tc - b.tc);
    const C = src.cmp ? (src.cmp.points || []).map((p) => ({ ...p, tc: p.t - half + src.cmp.shift })).sort((a, b) => a.tc - b.tc) : null;
    const ser = (arr, k) => (arr ? arr.map((p) => [p.tc, typeof p[k] === "number" ? p[k] : null]) : null);
    const L = { flow: ser(P, "flow"), ret: ser(P, "ret"), set: ser(P, "set"), fsup: ser(P, "fsup"), fret: ser(P, "fret") };
    const B = C ? { flow: ser(C, "flow"), ret: ser(C, "ret"), set: ser(C, "set"), fsup: ser(C, "fsup"), fret: ser(C, "fret") } : {};
    const idx = P.map((p, i) => [p.tc, i]), cidx = C ? C.map((p, i) => [p.tc, i]) : [];
    const hasFloor = P.some((p) => typeof p.fsup === "number" || typeof p.fret === "number");
    const multiDay = src.end - src.start > 86400 + 60;
    const when = (t) => (multiDay ? new Date(t * 1000).toLocaleDateString([], { weekday: "short", day: "numeric" }) + " " : "") + hhmm(t);
    const burnOf = (p) => (p && BURNING[p.status] ? Math.round(p.mod || 0) : 0);
    const inWin = (w) => P.filter((p) => p.tc >= w.t0 && p.tc <= w.t1);
    const TOKEN = "⁣status⁣";
    let readCode = null;
    const legend = [
      { id: "flow", label: "Flow", swc: "sw", sw: "background:var(--c-flow)" },
      { id: "ret", label: "Return", swc: "sw", sw: "background:var(--c-return)" },
      { id: "set", label: "Setpoint sent", swc: "sw dash", sw: "" },
      ...(hasFloor ? [{ id: "floor", label: "Floor supply / return", swc: "sw", sw: "background:var(--c-fsup)" }] : []),
      { id: "burner", label: "Burner", swc: "sw box", sw: "background:var(--c-flame)" },
      { id: "events", label: "Events", swc: "sw dia", sw: "background:var(--muted)" },
    ];
    const extras = `<span><i class="sw box" style="background:var(--c-flame)"></i>heating</span><span><i class="sw box" style="background:var(--c-hw)"></i>hot water</span><span><i class="sw box tint"></i>anti-cycling pause</span>${
      C ? `<span><i class="sw" style="background:var(--c-flow);opacity:.35"></i>faint: the earlier period</span>` : ""}`;
    const html = this._ck.html(key, {
      start: src.start, end: src.end, min: Math.min(src.end - src.start, Math.max(1800, 1800 * (src.step || 1))), cls: "bw",
      controls: src.controls || "",
      latest: src.live ? " · latest" : "",
      resetWord: src.reset || (src.live ? "Back to latest" : "Show the whole period"),
      summary: (w) => {
        const W = inWin(w);
        if (!W.some((p) => p.status)) return P.length ? "No readings in this part of the range" : src.empty || "Collecting readings · the chart fills in as they arrive";
        return (src.step || 1) === 1 ? this._summary(W, w.span / 60)
          : `One point every ${src.step} min: a burn anywhere in it shows as a bar. Zoom in for the shape; the numbers below are exact.`;
      },
      readout: (t, w) => {
        let i = ChartKit.at(idx, t)?.[1];
        if (i == null) return { t, time: "", vals: [] };
        while (i > 0 && !P[i].status && P[i - 1].tc >= w.t0) i--;
        const p = P[i];
        const c = C ? C[ChartKit.at(cidx, p.tc, half * 1.01 + 1)?.[1]] || null : null;
        const hid = w.hidden;
        const was = (v) => (C ? v : null);
        readCode = p.status || null;
        const mod = burnOf(p), cmod = burnOf(c);
        // The readout lists only what the legend shows.
        const vals = [{ k: TOKEN, v: this._codes?.status?.[p.status]?.label || "" }];
        if (!hid.has("flow")) vals.push({ k: "Flow", v: f1(p.flow), was: was(f1(c?.flow)), swc: "sw", sw: "background:var(--c-flow)" });
        if (!hid.has("ret")) vals.push({ k: "Return", v: f1(p.ret), was: was(f1(c?.ret)), swc: "sw", sw: "background:var(--c-return)" });
        if (!hid.has("set")) vals.push({ k: "Set", v: p.set != null ? String(Math.round(p.set)) : "—", was: was(c?.set != null ? String(Math.round(c.set)) : "—"), swc: "sw dash", sw: "" });
        if (!hid.has("burner")) vals.push({ k: "Burner", v: mod ? `${mod} %` : "off", was: was(c ? (cmod ? `${cmod} %` : "off") : "—"), swc: "sw box", sw: BURNING[p.status] === "w" ? "background:var(--c-hw)" : "background:var(--c-flame)" });
        if (hasFloor && !hid.has("floor")) {
          vals.push({ k: "Floor supply", v: f1(p.fsup), was: was(f1(c?.fsup)), swc: "sw", sw: "background:var(--c-fsup)" },
            { k: "Floor return", v: f1(p.fret), was: was(f1(c?.fret)), swc: "sw", sw: "background:var(--c-fret)" });
        }
        return { t: p.tc, time: when(p.t), vals, tail: C ? `was = ${when(p.t - src.cmp.shift)}` : "" };
      },
      snapLabel: (t) => when(t),
      panels: (w) => {
        const hid = w.hidden;
        const show = (k) => !hid.has(k);
        const seen = (s) => ChartKit.seen(s, w);
        const keys = ["flow", "ret", "set"].filter(show);
        const floorOn = hasFloor && show("floor");
        const series = [...keys.flatMap((k) => [seen(L[k]), seen(B[k])]), ...(floorOn ? [seen(L.fsup), seen(L.fret), seen(B.fsup), seen(B.fret)] : [])];
        let [lo, hi] = tempRange(series.some((a) => a.length) ? series : [seen(L.flow), seen(L.ret)]);
        const step = hi - lo <= 10 ? 2 : hi - lo <= 20 ? 4 : 5;
        lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
        const H = 140;
        const sc = ChartKit.scale(lo, hi, H, step);
        const line = (pts, stroke, extra) => (pts ? `<path d="${ChartKit.path(pts, w, sc.y)}" fill="none" stroke="${stroke}" vector-effect="non-scaling-stroke" stroke-linejoin="round"${extra}></path>` : "");
        const faint = ' stroke-opacity=".35" stroke-width="1.25"';
        const last = (pts) => { const v = seen(pts); return v.length ? v[v.length - 1] : null; };
        const labs = [];
        const top = (v) => (sc.y(v) / H) * 100;
        const lf = last(L.flow), ls = last(L.set), lr = last(L.ret);
        if (lf != null && show("flow")) labs.push(["Flow " + f1(lf), "var(--c-flow)", top(lf)]);
        if (ls != null && show("set")) labs.push(["Set " + Math.round(ls), "var(--muted)", top(ls)]);
        if (lr != null && show("ret")) labs.push(["Return " + f1(lr), "var(--c-return)", top(lr)]);
        labs.sort((a, b) => a[2] - b[2]);
        for (let i = 1; i < labs.length; i++) if (labs[i][2] - labs[i - 1][2] < 11) labs[i][2] = labs[i - 1][2] + 11;
        const empty = !inWin(w).some((p) => p.status);
        const water = `<div class="ck-pt">Boiler water · °C</div>
          <div class="ck-p" style="height:${H}px">${ChartKit.ylabs(sc.ticks, (v) => `${v}°`)}
            ${labs.map(([txt, col, tp]) => `<div class="ck-rl" style="top:${tp.toFixed(1)}%;color:${col}">${esc(txt)}</div>`).join("")}
            <svg viewBox="0 0 1000 ${H}" preserveAspectRatio="none" aria-hidden="true">${ChartKit.grid(sc.ticks)}
              ${C ? [show("flow") && line(B.flow, "var(--c-flow)", faint), show("ret") && line(B.ret, "var(--c-return)", faint),
                floorOn && line(B.fsup, "var(--c-fsup)", faint), floorOn && line(B.fret, "var(--c-fret)", faint)].filter(Boolean).join("") : ""}
              ${show("set") ? line(L.set, "var(--c-set)", ' stroke-width="1.25" stroke-dasharray="5 4"') : ""}
              ${show("ret") ? line(L.ret, "var(--c-return)", ' stroke-width="1.75"') : ""}
              ${show("flow") ? line(L.flow, "var(--c-flow)", ' stroke-width="1.75"') : ""}
              ${floorOn ? line(L.fsup, "var(--c-fsup)", ' stroke-width="1.5"') + line(L.fret, "var(--c-fret)", ' stroke-width="1.5"') : ""}
            </svg>${empty ? `<div class="ck-empty">${esc(P.length ? "No readings in this part of the range" : src.empty || "Collecting readings · the chart fills in as they arrive")}</div>` : ""}</div>`;
        let burner = "";
        if (show("burner")) {
          // One bar per run of the same phase and power; pauses (S.08) shaded behind.
          const bars = [], pauses = [];
          const W = P.filter((p) => p.tc + half >= w.t0 && p.tc - half <= w.t1);
          const x = (t) => Math.min(1000, Math.max(0, w.x(t)));
          let run = null, pause = null;
          const flushRun = () => { if (run) { const h = (run.mod / 100) * 56; bars.push(`<rect x="${x(run.a).toFixed(1)}" y="${(56 - h).toFixed(1)}" width="${Math.max(x(run.b) - x(run.a), 1.2).toFixed(1)}" height="${h.toFixed(1)}" fill="${run.ph === "h" ? "var(--c-flame)" : "var(--c-hw)"}"></rect>`); run = null; } };
          const flushPause = () => { if (pause) { pauses.push(`<rect x="${x(pause.a).toFixed(1)}" y="0" width="${Math.max(x(pause.b) - x(pause.a), 1).toFixed(1)}" height="56" fill="var(--muted)" fill-opacity=".22"></rect>`); pause = null; } };
          let prev = null;
          for (const p of W) {
            const a = p.tc - half, b = p.tc + half;
            if (prev && p.tc - prev.tc > half * 3) { flushRun(); flushPause(); }
            const ph = BURNING[p.status] || null, mod = burnOf(p);
            if (ph && run && run.ph === ph && run.mod === mod) run.b = b; else { flushRun(); if (ph) run = { a, b, ph, mod }; }
            if (p.status === "S.08") { if (pause) pause.b = b; else pause = { a, b }; } else flushPause();
            prev = p;
          }
          flushRun(); flushPause();
          burner = `<div class="ck-pt">Burner · % of max power</div>
          <div class="ck-p" style="height:56px">${ChartKit.ylabs([{ v: 100, top: "0%" }, { v: 50, top: "50%" }, { v: 0, top: "100%" }], String)}
            <div class="ck-rl" style="top:67%;color:var(--muted);font-weight:400">min ≈ 33 %</div>
            <svg viewBox="0 0 1000 56" preserveAspectRatio="none" aria-hidden="true"><rect x="0" y="0" width="1000" height="56" fill="var(--raised)"></rect>${pauses.join("")}${bars.join("")}
              <line x1="0" x2="1000" y1="37.5" y2="37.5" stroke="var(--ink)" stroke-width="1" stroke-dasharray="3 3" stroke-opacity=".7" vector-effect="non-scaling-stroke"></line></svg></div>`;
        }
        let events = "";
        if (show("events")) {
          const ev = (src.log || []).filter((e) => e.t >= w.t0 && e.t <= w.t1).map((e, i) => {
            const pc = w.f(e.t) * 100;
            const id = `ev-${key}-${i}`;
            return `<span class="evw" style="left:${pc.toFixed(2)}%"><button type="button" class="evm k-${e.source === "Underfloor" ? "loop" : "flow"}" data-act="info" data-v="${id}" aria-label="Explain ${esc(e.what)}"></button>${
              this._s.openInfo === id ? `<div class="dd-scrim" data-act="close"></div><div class="info-pop${pc > 60 ? " r" : ""}" role="dialog"><b>${esc(when(e.t))} · ${esc(e.what)}</b>${esc(e.why)}</div>` : ""}</span>`;
          }).join("");
          events = `<div class="ck-pt">Events · tap a marker</div><div class="bc-ev">${ev}</div>`;
        }
        return water + burner + events;
      },
      legend, extras,
    });
    // The status code in the readout keeps its (i): the kit writes text, so its place is marked and filled here.
    const info = readCode && this._codes?.status?.[readCode];
    return html.replace(new RegExp(`<span class="bc-v">${TOKEN} <b>([^<]*)</b></span>`), (_m, label) =>
      `<span class="codeline"><span class="code">${esc(readCode || "—")}</span>${info ? this._info(`rd-${key}`, `${readCode} · ${info.label}`, info.explain) : ""}</span>${label ? `<span class="bc-lbl">${label}</span>` : ""}`);
  }

  /** Burns in the points shown: counts, median heating burn, duty and time at minimum. */
  _summary(W, minutes) {
    const runs = (ph) => { const out = []; let n = 0; for (const p of [...W, {}]) { if (BURNING[p.status] === ph) n++; else if (n) { out.push(n); n = 0; } } return out; };
    const hr = runs("h"), wr = runs("w");
    const med = (a) => { if (!a.length) return 0; const c = [...a].sort((x, y) => x - y); return c[Math.floor(c.length / 2)]; };
    let hMin = 0, atMin = 0;
    for (const p of W) if (BURNING[p.status] === "h") { hMin++; if (Math.round(p.mod || 0) <= 33) atMin++; }
    return `${hr.length} heating burns · ${wr.length} hot water · median heating burn ${med(hr)} min · duty ${Math.round((hMin / Math.max(1, minutes)) * 100)} % · at minimum ${hMin ? Math.round((atMin / hMin) * 100) : 0} %`;
  }

  // ---- History · burner starts per day: one bar a day, the comparison's day beside it -------------

  _daysChart(h) {
    const [r0, r1] = h.range;
    const n = daysIn(r0, r1);
    const dates = Array.from({ length: n }, (_, k) => addDays(r0, k));
    const byDate = Object.fromEntries((h.starts_per_day || []).map((d) => [d.date, d]));
    const base = h.base_starts_per_day || null;
    const D = dates.map((date, k) => ({ date, t: dOf(date).getTime() / 1000, cur: byDate[date] || null, was: base ? base[k] || null : null }));
    const start = dOf(r0).getTime() / 1000 - 43200, end = dOf(r1).getTime() / 1000 + 43200;
    const tkIso = h.takeover_at ? isoOf(new Date(h.takeover_at * 1000)) : null;
    const b = h.base_kpis;
    const avg = b ? (b.heating_starts_per_day || 0) + (b.hot_water_starts_per_day || 0) : null;
    const PARTS = [["heating", "Heating", "var(--accent)"], ["hot_water", "Hot water", "var(--c-hw)"], ["unclassified", "Too short to classify", "var(--muted)"]];
    const inWin = (w) => D.filter((d) => d.t >= w.t0 && d.t <= w.t1);
    const label = (d) => dOf(d.date).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
    const total = (x, hid) => (x ? PARTS.filter(([k]) => !hid.has(k)).reduce((s, [k]) => s + (x[k] || 0), 0) : null);
    return this._ck.html("days", {
      start, end, unit: 86400, min: Math.min(7 * 86400, end - start), cls: "slim",
      summary: (w) => {
        const W = inWin(w).filter((d) => d.cur);
        if (!W.length) return "No days recorded in this part of the range";
        const sum = (k) => W.reduce((s, d) => s + (d.cur[k] || 0), 0);
        return `${sum("heating") + sum("hot_water") + sum("unclassified")} starts over ${W.length} ${W.length === 1 ? "day" : "days"} · ${sum("heating")} heating, ${sum("hot_water")} hot water`;
      },
      readout: (t, w) => {
        const W = inWin(w);
        const d = W.reduce((a, x) => (Math.abs(x.t - t) < Math.abs(a.t - t) ? x : a), W[W.length - 1] || D[D.length - 1]);
        const hid = w.hidden;
        const vals = !d.cur ? [] : [
          ...PARTS.filter(([k]) => !hid.has(k)).map(([k, name, colour]) => ({ k: name, v: String(d.cur[k] || 0), was: base ? (d.was ? String(d.was[k] || 0) : "—") : null, swc: "sw box", sw: `background:${colour}` })),
          { k: "Total", v: String(total(d.cur, hid)), was: base ? (d.was ? String(total(d.was, hid)) : "—") : null },
        ];
        const notes = [!d.cur ? "Nothing recorded this day." : d.cur.approximate ? "Estimated from once-a-minute readings." : "",
          d.date === tkIso ? "This module took over this day." : "", base && d.was ? `was = ${label({ date: d.was.date })}` : ""].filter(Boolean).join(" ");
        return { t: d.t, time: label(d), vals, tail: notes };
      },
      snaps: (w) => inWin(w).map((d) => d.t),
      snapLabel: (t) => new Date(t * 1000).toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" }),
      axis: (w) => {
        const W = inWin(w);
        const every = Math.max(1, Math.ceil(W.length / 10));
        return W.filter((_, k) => (W.length - 1 - k) % every === 0).map((d, k) => {
          const pc = w.f(d.t) * 100;
          return `<span${k % 2 ? ' class="alt"' : ""} style="left:${pc.toFixed(2)}%;transform:translateX(-50%)">${esc(dOf(d.date).toLocaleDateString([], { weekday: "short", day: "numeric" }))}</span>`;
        }).join("");
      },
      panels: (w) => {
        const hid = w.hidden;
        const W = inWin(w);
        const most = Math.max(10, avg || 0, ...W.map((d) => Math.max(total(d.cur, hid) || 0, total(d.was, hid) || 0)));
        const top = Math.ceil(most / 20) * 20, H = 160;
        const sc = ChartKit.scale(0, top, H, top / 2);
        const slot = 1000 / Math.max(1, w.span / 86400);
        const bw = Math.min(slot * (base ? 0.32 : 0.5), 40);
        const stack = (x, cx, fade) => {
          let y = H;
          return PARTS.filter(([k]) => !hid.has(k)).map(([k, , colour]) => {
            const v = x[k] || 0;
            if (!v) return "";
            const hgt = (v / top) * H;
            y -= hgt;
            return `<rect x="${cx.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${hgt.toFixed(1)}" fill="${colour}"${fade ? ' fill-opacity=".45"' : ""}></rect>`;
          }).join("");
        };
        const bars = W.map((d) => {
          const cx = w.x(d.t);
          const was = base && d.was ? (() => { const tot = total(d.was, hid) || 0; const hgt = (tot / top) * H; return `<rect x="${(cx - bw - 1).toFixed(1)}" y="${(H - hgt).toFixed(1)}" width="${bw.toFixed(1)}" height="${hgt.toFixed(1)}" fill="var(--c-base)"></rect>`; })() : "";
          const cur = d.cur ? stack(d.cur, base ? cx + 1 : cx - bw / 2, d.cur.approximate) : "";
          const tk = d.date === tkIso ? `<line x1="${w.x(d.t - 43200).toFixed(1)}" x2="${w.x(d.t - 43200).toFixed(1)}" y1="0" y2="${H}" stroke="var(--accent-ink)" stroke-width="1.5" vector-effect="non-scaling-stroke"></line>` : "";
          return was + cur + tk;
        }).join("");
        const avgLine = avg != null ? `<line x1="0" x2="1000" y1="${sc.y(avg).toFixed(1)}" y2="${sc.y(avg).toFixed(1)}" stroke="var(--muted)" stroke-width="1" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"></line>` : "";
        return `<div class="ck-p" style="height:${H}px">${ChartKit.ylabs(sc.ticks, String)}
          <svg viewBox="0 0 1000 ${H}" preserveAspectRatio="none" aria-hidden="true">${ChartKit.grid(sc.ticks)}${avgLine}${bars}</svg>${
          W.some((d) => d.cur) ? "" : `<div class="ck-empty">No days recorded in this part of the range.</div>`}</div>`;
      },
      legend: PARTS.map(([id, name, colour]) => ({ id, label: name, swc: "sw box", sw: `background:${colour}` })),
      extras: `${base ? `<span><i class="sw box" style="background:var(--c-base)"></i>The comparison's day</span><span><i class="sw dash" style="border-top-color:var(--muted)"></i>Comparison, average a day</span>` : ""}<span><i class="sw box" style="background:var(--accent);opacity:.45"></i>Lighter: estimated days</span>${tkIso ? `<span><i class="sw" style="background:var(--accent-ink)"></i>Module took over</span>` : ""}`,
    });
  }

  // ---- History and Settings (Tasks 13 and 14) ---------------------------

  // ---- History period picker -------------------------------------------

  _takeoverIso() {
    const t = this._history?.takeover_at;
    return t ? isoOf(new Date(t * 1000)) : null;
  }

  _historyTab() {
    const h = this._history;
    const sel = this._hist();
    const toolbar = this._pk.bar("hist", this._histCfg());
    if (!h) return `<main>${toolbar}<div class="empty">Loading history…</div></main>`;
    const period = fmtRange(h.range[0], h.range[1]);
    const br = h.base_range;
    const brText = br ? fmtRange(br[0], br[1]) : "";
    const cmpKind = sel.cmp.kind === "lastyear" ? "lastyear" : h.compare;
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

    const bars = (h.starts_per_day || []).length ? this._daysChart(h) : `<div class="empty">No days recorded in this range yet.</div>`;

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
    const tempChart = !hc ? `<div class="empty">Loading the chart…</div>`
      : hc.error ? `<div class="empty">The chart could not be loaded: ${esc(hc.error)}</div>`
        : this._tempChart("day", { points: hc.points, step: hc.step, start: hc.start, end: hc.end, log: h.log,
          cmp: hc.compare ? { points: hc.compare.points, shift: hc.start - hc.compare.start, start: hc.compare.start } : null,
          reset: "Show whole period",
          empty: "No readings recorded for this period. Home Assistant keeps raw readings for its recorder's retention, about 10–30 days." });
    const takeover = h.takeover_at ? `<div class="small kpinote">This module took over on ${new Date(h.takeover_at * 1000).toLocaleDateString([], { day: "numeric", month: "short" })}.</div>` : "";
    return `<main>${toolbar}
      <div class="small cmpnote">${esc(cmpNote)}</div>
      <section><div class="sl">${period}${cmpName ? `<span class="est">vs ${cmpName}</span>` : ""}</div><div class="grid g4">${cells}</div>
        <div class="small kpinote">Heating burns only. Hot water burns (S.10–S.17) are counted separately, because every hot tap fires this combi boiler.</div>${takeover}</section>
      <section><div class="sl">Temperatures · ${esc(sel.label)}${hc?.compare ? `<span class="est">faint lines: ${esc(sel.cmp.label.toLowerCase())}</span>` : ""}</div><div class="band">${tempChart}</div></section>
      <section><div class="sl">Burner starts per day <span class="est">— heating and hot water${h.base_starts_per_day ? `, beside the comparison's day` : ""}</span></div><div class="band">${bars}</div></section>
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
          ${field("adaptive.too_slow", "Too slow below", "°C/h over 30 min", "How fast the room warmed over the last 30 min, as Room Thermostat measures it.")}
          ${field("adaptive.wait_min", "Wait between steps", "min", "Gives the radiators time to respond.")}
          ${field("adaptive.ceiling", "Ceiling", "°C", "Never raised above this.")}
          ${field("adaptive.back_within", "Step back down within", "°C of target", "One step down per wait period.")}
        </div>
      </div></section>
      ${this._lk.html()}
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
