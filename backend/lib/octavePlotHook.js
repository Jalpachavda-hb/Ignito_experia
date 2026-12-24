/**
 * GNU Octave / MATLAB Runtime & Plot Interceptor Hook
 *
 * Ensures headless GNU Octave scripts inside minimal ECS containers have:
 * 1. A valid FreeSans/TTF font + Fontconfig setup so `ft_manager` / `ft_text_renderer`
 *    never aborts on missing `/usr/share/fonts/opentype/freefont/FreeSans.otf`.
 * 2. Headless defaults (`defaultfigurevisible = 'off'`, quiet gnuplot toolkit warning).
 * 3. Automatic capture of open Octave figures via `atexit` into
 *    `<!-- VLAB_PLOT_START --> ... <!-- VLAB_PLOT_END -->` for the IDE Graph / Plot tab.
 */

// 4,756-byte minimal valid SFNT TrueType font ("FreeSans") verified with FreeType (FT2Font)
// providing non-zero glyph metrics for printable ASCII 0x20..0x7E when no system font exists.
export const FALLBACK_FREESANS_TTF_B64 =
  "AAEAAAAKAIAAAwAgT1MvMk1PYKEAAACsAAAAVmNtYXAADACxAAABBAAAACxnbHlmB1QKKAAAATgAAA1caGVhZGFOQ44AAA6MAAAANmhoZWEDIgHJAAAOxAAAACRobXR40PwdsAAADugAAAGAbG9jYQACgWQAABBoAAABhG1heHAAYgAGAAAR7AAAACBuYW1lBg8SqgAAEgwAAABocG9zdP+fADIAABJ0AAAAIAABAfQBkAAFAAACigJYAAAAAAKKAlgAAADIADIA+gAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAABWTEFCAEAAIAB+AyD/OAAAAyAAyAAAAAAAAAAAAAAAAAABAAMAAQAAAAwABAAgAAAABAAEAAEAAAB+//8AAAAg////4QABAAAAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAFAAAAHgAqgAAwAAAQEBAQBQAAABkAAAAAACqAAA/VgAAAABAAAAAQAA27OvRV8PPPUACwPoAAAAAAAAAAAAAAAAAAAAAABQAAAB4AKoAAAACAACAAEAAAAAAAEAAAMg/zgAAAIwAAAAAAAAAAEAAAAAAAAAAAAAAAAAAABgAjAAUAEsAAACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAjAAUAIwAFACMABQAAAAAAAAACQAAAAkAAAASAAAAGwAAACQAAAAtAAAANgAAAD8AAABIAAAAUQAAAFoAAABjAAAAbAAAAHUAAAB+AAAAhwAAAJAAAACZAAAAogAAAKsAAAC0AAAAvQAAAMYAAADPAAAA2AAAAOEAAADqAAAA8wAAAPwAAAEFAAABDgAAARcAAAEgAAABKQAAATIAAAE7AAABRAAAAU0AAAFWAAABXwAAAWgAAAFxAAABegAAAYMAAAGMAAABlQAAAZ4AAAGnAAABsAAAAbkAAAHCAAABywAAAdQAAAHdAAAB5gAAAe8AAAH4AAACAQAAAgoAAAITAAACHAAAAiUAAAIuAAACNwAAAkAAAAJJAAACUgAAAlsAAAJkAAACbQAAAnYAAAJ/AAACiAAAApEAAAKaAAACowAAAqwAAAK1AAACvgAAAscAAALQAAAC2QAAAuIAAALrAAAC9AAAAv0AAAMGAAADDwAAAxgAAAMhAAADKgAAAzMAAAM8AAADRQAAA04AAANXAABAAAAYAAEAAEAAAAAAAIAAAAAAAAAAAAAAAAAAAAAAAAAAwAqAAMAAQQJAAEAEAAAAAMAAQQJAAIADgAQAAMAAQQJAAQAIAAeAEYAcgBlAGUAUwBhAG4AcwBSAGUAZwB1AGwAYQByAEYAcgBlAGUAUwBhAG4AcwAgAFIAZQBnAHUAbABhAHIAAwAAAAAAAP+cADIAAAAAAAAAAAAAAAAAAAAAAAAAAA==";

const VLAB_INIT_M = `function vlab_init()
  try
    warning('off', 'Octave:gnuplot-graphics');
  catch
  end
  try
    set(0, 'defaultfigurevisible', 'off');
  catch
  end
  try
    if exist('/tmp/vlab_fonts/fontfamily.txt', 'file')
      fid = fopen('/tmp/vlab_fonts/fontfamily.txt', 'r');
      if fid ~= -1
        fname = strtrim(fread(fid, '*char')');
        fclose(fid);
        if ~isempty(fname)
          set(0, 'defaultaxesfontname', fname);
          set(0, 'defaulttextfontname', fname);
        end
      end
    end
  catch
  end
  try
    atexit('vlab_flush_plots');
  catch
  end
endfunction
`;

const VLAB_FLUSH_PLOTS_M = `function vlab_flush_plots()
  try
    stamp = sprintf('/tmp/_vlab_oct/done_%d', getpid());
    if exist(stamp, 'file')
      return;
    end
    fid_stamp = fopen(stamp, 'w');
    if fid_stamp ~= -1
      fclose(fid_stamp);
    end

    figs = [];
    try
      figs = findobj(0, 'type', 'figure');
    catch
      try
        figs = allchild(0);
      catch
        figs = [];
      end
    end
    if isempty(figs)
      return;
    end
    figs = flipud(figs(:));

    blocks = '';
    for idx = 1:numel(figs)
      fig = figs(idx);
      if ~ishandle(fig)
        continue;
      end
      try
        if isempty(get(fig, 'children'))
          continue;
        end
      catch
      end
      try
        set(fig, 'visible', 'off');
      catch
      end

      png_path = sprintf('/tmp/_vlab_oct/fig_%d_%d.png', getpid(), idx);
      svg_path = sprintf('/tmp/_vlab_oct/fig_%d_%d.svg', getpid(), idx);
      rendered = '';
      mime = 'image/png';

      try
        print(fig, png_path, '-dpng', '-r150');
        if exist(png_path, 'file')
          rendered = png_path;
        end
      catch
        try
          print(fig, png_path, '-dpng');
          if exist(png_path, 'file')
            rendered = png_path;
          end
        catch
        end
      end

      if isempty(rendered)
        try
          print(fig, svg_path, '-dsvg');
          if exist(svg_path, 'file')
            rendered = svg_path;
            mime = 'image/svg+xml';
          end
        catch
        end
      end

      if ~isempty(rendered)
        try
          [st, b64] = system(sprintf('base64 -w0 "%s" 2>/dev/null || base64 "%s"', rendered, rendered));
          if st == 0 && ~isempty(b64)
            b64 = strrep(strrep(strtrim(b64), char(10), ''), char(13), '');
            blocks = [blocks, '<div class="plot-card"><img src="data:', mime, ';base64,', b64, '" alt="Octave Plot ', num2str(idx), '" /></div>'];
          end
        catch
        end
        try
          unlink(rendered);
        catch
        end
      end
    end

    if ~isempty(blocks)
      html = [ ...
        '<!DOCTYPE html><html><head><meta charset="utf-8"/>', ...
        '<meta name="viewport" content="width=device-width, initial-scale=1.0"/>', ...
        '<style>', ...
        'html, body { margin: 0; padding: 12px; box-sizing: border-box; width: 100%; min-height: 100%; background: #ffffff; display: flex; flex-direction: column; justify-content: safe center; align-items: safe center; gap: 16px; overflow: auto !important; }', ...
        '.plot-card { margin: auto; }', ...
        'img { max-width: 100%; height: auto; display: block; border-radius: 8px; box-shadow: 0 4px 20px rgba(0,0,0,0.15); }', ...
        '@media (max-width: 720px) { img { max-width: none; width: auto; } }', ...
        '</style></head><body>', blocks, '</body></html>' ...
      ];
      printf('\\n<!-- VLAB_PLOT_START -->\\n%s\\n<!-- VLAB_PLOT_END -->\\n', html);
      fflush(stdout);
    end
  catch
  end
endfunction
`;

export const buildOctaveSetupScript = (targetCode = "") => {
  const initB64 = Buffer.from(VLAB_INIT_M, "utf-8").toString("base64");
  const flushB64 = Buffer.from(VLAB_FLUSH_PLOTS_M, "utf-8").toString("base64");
  const targetB64 = targetCode ? Buffer.from(targetCode, "utf-8").toString("base64") : "";

  return `#!/bin/sh
mkdir -p /tmp/_vlab_oct /tmp/vlab_fonts /tmp/vlab_fc_cache /tmp/vlab_xdg/fonts 2>/dev/null || true
rm -f /tmp/_vlab_oct/done_* 2>/dev/null || true

printf '%s' '${initB64}' | base64 -d > /tmp/_vlab_oct/vlab_init.m
printf '%s' '${flushB64}' | base64 -d > /tmp/_vlab_oct/vlab_flush_plots.m
${targetB64 ? `printf '%s' '${targetB64}' | base64 -d > /tmp/_vlab_oct/run_target.m` : ""}

FONT_FILE="/usr/share/fonts/opentype/freefont/FreeSans.otf"
FONT_FAMILY="FreeSans"
rm -f /tmp/vlab_fonts/reexec_needed 2>/dev/null || true

if [ ! -s "$FONT_FILE" ]; then
  touch /tmp/vlab_fonts/reexec_needed 2>/dev/null || true
  printf '%s' '${FALLBACK_FREESANS_TTF_B64}' | base64 -d > /tmp/vlab_fonts/VLabFreeSans.ttf 2>/dev/null || true
  cp -f /tmp/vlab_fonts/VLabFreeSans.ttf /tmp/vlab_xdg/fonts/FreeSans.ttf 2>/dev/null || true
  FONT_FILE="/tmp/vlab_fonts/VLabFreeSans.ttf"

  FOUND_FONT=$(find /usr/share/fonts /usr/local/share/fonts -type f \\( -name 'FreeSans.otf' -o -name 'FreeSans.ttf' -o -name 'DejaVuSans.ttf' -o -name 'LiberationSans-Regular.ttf' -o -name 'NotoSans-Regular.ttf' \\) 2>/dev/null | head -n 1)
  if [ -n "$FOUND_FONT" ] && [ -s "$FOUND_FONT" ]; then
    FONT_FILE="$FOUND_FONT"
    if command -v fc-query >/dev/null 2>&1; then
      DETECTED_FAMILY=$(fc-query --format='%{family[0]}' "$FONT_FILE" 2>/dev/null | head -n 1)
      if [ -n "$DETECTED_FAMILY" ]; then
        FONT_FAMILY="$DETECTED_FAMILY"
      fi
    else
      case "$FONT_FILE" in
        *DejaVuSans*) FONT_FAMILY="DejaVu Sans" ;;
        *LiberationSans*) FONT_FAMILY="Liberation Sans" ;;
        *NotoSans*) FONT_FAMILY="Noto Sans" ;;
        *) FONT_FAMILY="FreeSans" ;;
      esac
    fi
  fi

  mkdir -p /usr/share/fonts/opentype/freefont 2>/dev/null || true
  if [ ! -e /usr/share/fonts/opentype/freefont/FreeSans.otf ]; then
    ln -sf "$FONT_FILE" /usr/share/fonts/opentype/freefont/FreeSans.otf 2>/dev/null || cp -f "$FONT_FILE" /usr/share/fonts/opentype/freefont/FreeSans.otf 2>/dev/null || true
  fi
fi

printf '%s' "$FONT_FAMILY" > /tmp/vlab_fonts/fontfamily.txt 2>/dev/null || true

cat > /tmp/vlab_fonts.conf << EOF
<fontconfig>
  <include ignore_missing="yes">/etc/fonts/fonts.conf</include>
  <dir>/tmp/vlab_fonts</dir>
  <dir>/tmp/vlab_xdg/fonts</dir>
  <dir>/usr/share/fonts</dir>
  <cachedir>/tmp/vlab_fc_cache</cachedir>
  <match target="pattern">
    <edit name="family" mode="append" binding="weak">
      <string>$FONT_FAMILY</string>
    </edit>
  </match>
  <alias>
    <family>FreeSans</family>
    <prefer><family>$FONT_FAMILY</family><family>FreeSans</family></prefer>
  </alias>
  <alias>
    <family>*</family>
    <prefer><family>$FONT_FAMILY</family><family>FreeSans</family></prefer>
  </alias>
  <alias>
    <family>sans-serif</family>
    <prefer><family>$FONT_FAMILY</family><family>FreeSans</family></prefer>
  </alias>
</fontconfig>
EOF

if command -v fc-cache >/dev/null 2>&1; then
  FONTCONFIG_FILE=/tmp/vlab_fonts.conf fc-cache -f /tmp/vlab_fonts >/dev/null 2>&1 || true
fi
`;
};

export const getOctaveSetupScriptB64 = (targetCode = "") =>
  Buffer.from(buildOctaveSetupScript(targetCode), "utf-8").toString("base64");

const stripLeadingComments = (code = "") => {
  let s = String(code || "").replace(/^\uFEFF/, "");
  let prev;
  do {
    prev = s;
    s = s.replace(/^\s+/, "");
    if (s.startsWith("%{")) {
      const end = s.indexOf("%}");
      if (end === -1) return "";
      s = s.slice(end + 2);
    } else if (s.startsWith("%") || s.startsWith("#")) {
      const nl = s.indexOf("\n");
      if (nl === -1) return "";
      s = s.slice(nl + 1);
    }
  } while (s !== prev);
  return s;
};

export const shouldInjectOctaveHook = (code = "") => {
  if (!code || typeof code !== "string") return false;
  if (code.includes("vlab_init") || code.includes("vlab_flush_plots")) return false;
  const trimmed = stripLeadingComments(code);
  if (!trimmed) return false;
  // Do not turn standalone MATLAB/Octave function or classdef files into scripts.
  if (/^(?:function|classdef)\b/.test(trimmed)) return false;
  return true;
};

const hasLocalFunctions = (code = "") => /(?:^|\r?\n)\s*function\b/.test(code);

/**
 * Wraps an Octave/MATLAB script with a single-line initialization call on line 1
 * (preserving 1-based user line numbers) and flushes open figures on exit.
 */
export const wrapOctaveCode = (code = "") => {
  if (!shouldInjectOctaveHook(code)) return code;
  const normalized = String(code).replace(/^\uFEFF/, "");
  const suffix = hasLocalFunctions(normalized) ? "" : "\ntry, vlab_flush_plots(); catch, end\n";
  const targetCode = `addpath("/tmp/_vlab_oct"); vlab_init(); ${normalized}${suffix}`;
  const setupB64 = getOctaveSetupScriptB64(targetCode);
  // When container `/execute` launches `octave-cli` without `FONTCONFIG_FILE`, re-exec once
  // with `FONTCONFIG_FILE=/tmp/vlab_fonts.conf` and `XDG_DATA_HOME=/tmp/vlab_xdg` before
  // Fontconfig initializes so `ft_manager` resolves a valid font even on read-only systems.
  const initPrefix =
    `vlab_rc=-1; try, if ~strcmp(getenv("VLAB_OCTAVE_BOOTED"),"1"), ` +
    `[~,~]=system("printf '%s' '${setupB64}' | base64 -d > /tmp/_vlab_setup.sh && sh /tmp/_vlab_setup.sh"); ` +
    `if exist("/tmp/vlab_fonts/reexec_needed","file") && ~strcmp(getenv("FONTCONFIG_FILE"),"/tmp/vlab_fonts.conf") && exist("/tmp/_vlab_oct/run_target.m","file"), ` +
    `vlab_st=system("FONTCONFIG_FILE=/tmp/vlab_fonts.conf FONTCONFIG_PATH=/tmp XDG_DATA_HOME=/tmp/vlab_xdg VLAB_OCTAVE_BOOTED=1 octave-cli --no-gui --quiet /tmp/_vlab_oct/run_target.m"); ` +
    `if vlab_st ~= 127 && vlab_st ~= 32512, vlab_rc=vlab_st; end; ` +
    `end; end; catch, end; ` +
    `if vlab_rc >= 0, if vlab_rc ~= 0, exit(1); else exit(0); end; end; clear vlab_rc vlab_st; ` +
    `try, addpath("/tmp/_vlab_oct"); vlab_init(); catch, end; `;

  return `${initPrefix}${normalized}${suffix}`;
};
