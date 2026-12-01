# Führt die Python-Zellen einer Claude-Nachricht aus, wie Zellen in einem Notebook (src/main/python.js ruft das auf,
# in einer Sandbox ohne Netz und ohne Schreibrechte außer im Arbeitsordner).
#   stdin:  {"zellen": ["code", …], "bilder": "<Ordner für PNGs>"}
#   stdout: [{"teile": [{"art": "text"|"fehler"|"tabelle"|"bild", …}], "ok": bool, "ms": int}, …]
# Alle Zellen einer Nachricht teilen sich die Variablen. Ausgaben in der Reihenfolge, in der sie entstehen: print,
# display(…), plt.show() und der letzte Ausdruck der Zelle (DataFrame/Series als Tabelle, sonst repr).
import ast, io, json, os, sys, time, traceback, uuid

TEXT_MAX = 6000
ZEILEN_MAX, SPALTEN_MAX = 20, 12
BILDER_MAX = 4

eingabe = json.loads(sys.stdin.read())
BILDER = eingabe["bilder"]
echt_stdout = sys.stdout
teile = []
bilder_gesamt = [0]


class Mitschrift(io.TextIOBase):
    def __init__(self, art):
        self.art = art

    def write(self, s):
        if not s:
            return 0
        if teile and teile[-1]["art"] == self.art:
            teile[-1]["t"] += s
        else:
            teile.append({"art": self.art, "t": s})
        return len(s)


def fmt(v):
    try:
        import numpy as np
        if isinstance(v, (float, np.floating)):
            if v != v:
                return "NaN"
            return f"{v:.4g}" if abs(v) >= 1e-4 or v == 0 else f"{v:.2e}"
    except Exception:
        pass
    s = str(v)
    return s if len(s) <= 60 else s[:57] + "…"


def tabelle(obj):
    import pandas as pd
    if isinstance(obj, pd.Series):
        obj = obj.to_frame(name=obj.name if obj.name is not None else "")
    zeilen, spalten = obj.shape
    sub = obj.iloc[:ZEILEN_MAX, :SPALTEN_MAX]
    return {
        "art": "tabelle",
        "spalten": [fmt(c) for c in sub.columns],
        "index": [fmt(i) for i in sub.index],
        "zeilen": [[fmt(v) for v in r] for r in sub.itertuples(index=False)],
        "mehrZeilen": max(0, zeilen - ZEILEN_MAX), "mehrSpalten": max(0, spalten - SPALTEN_MAX),
        "form": [zeilen, spalten],
    }


def zeigen(obj):
    if obj is None:
        return
    try:
        import pandas as pd
        if isinstance(obj, (pd.DataFrame, pd.Series)):
            teile.append(tabelle(obj))
            return
    except ImportError:
        pass
    mod = type(obj).__module__ or ""
    if mod.startswith("matplotlib"):
        bilder_sichern()
        return
    Mitschrift("text").write(repr(obj) + "\n")


def bilder_sichern():
    if "matplotlib.pyplot" not in sys.modules:
        return
    plt = sys.modules["matplotlib.pyplot"]
    for n in plt.get_fignums():
        fig = plt.figure(n)
        if bilder_gesamt[0] < BILDER_MAX:
            name = uuid.uuid4().hex + ".png"
            fig.savefig(os.path.join(BILDER, name), dpi=130, bbox_inches="tight", facecolor="white")
            teile.append({"art": "bild", "datei": name})
            bilder_gesamt[0] += 1
        plt.close(fig)


def matplotlib_vorbereiten():
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
    except ImportError:
        return
    plt.rcParams.update({
        "figure.figsize": (6.4, 3.8), "figure.dpi": 100, "axes.spines.top": False, "axes.spines.right": False,
        "axes.grid": True, "axes.axisbelow": True, "grid.alpha": 0.25, "axes.titleweight": "bold", "font.size": 10,
        "axes.prop_cycle": matplotlib.cycler(color=["#3b6fd8", "#e07a2e", "#2f9e6e", "#c2417b", "#7a5bd1", "#8a8a8a"]),
    })
    plt.show = lambda *a, **k: bilder_sichern()


def kuerzen():
    for t in teile:
        if t["art"] in ("text", "fehler") and len(t["t"]) > TEXT_MAX:
            t["t"] = t["t"][:TEXT_MAX] + f"\n… ({len(t['t']) - TEXT_MAX} Zeichen gekürzt)"


def display(*xs, **_):
    for x in xs:
        zeigen(x)


namen = {"__name__": "__main__", "display": display}
ergebnisse = []
matplotlib_vorbereiten()
for nr, code in enumerate(eingabe["zellen"], 1):
    teile = []
    t0 = time.time()
    ok = True
    sys.stdout, sys.stderr = Mitschrift("text"), Mitschrift("text")
    try:
        baum = ast.parse(code, filename=f"<zelle {nr}>")
        letzter = baum.body.pop() if baum.body and isinstance(baum.body[-1], ast.Expr) else None
        exec(compile(baum, f"<zelle {nr}>", "exec"), namen)
        if letzter is not None:
            wert = eval(compile(ast.Expression(letzter.value), f"<zelle {nr}>", "eval"), namen)
            zeigen(wert)
        bilder_sichern()
    except BaseException as e:  # auch SystemExit und KeyboardInterrupt: die Zelle endet, der Lauf nicht
        ok = False
        tb = traceback.extract_tb(e.__traceback__)
        eigene = [f for f in tb if f.filename.startswith("<zelle")]
        zeilen = traceback.format_list(eigene[-3:]) if eigene else []
        teile.append({"art": "fehler", "t": "".join(zeilen) + "".join(traceback.format_exception_only(type(e), e))})
        try:
            bilder_sichern()
        except Exception:
            pass
    finally:
        sys.stdout, sys.stderr = echt_stdout, sys.__stderr__
    kuerzen()
    ergebnisse.append({"teile": teile, "ok": ok, "ms": int((time.time() - t0) * 1000)})

echt_stdout.write(json.dumps(ergebnisse, ensure_ascii=False))
