"""One-screen defense console. Start via defense.sh board after its AWS checks."""
import collections
import curses as c
import json
import os
import queue
import subprocess as sp
import sys
import threading
import time

SERVICE = "restaurant-service"
events = queue.Queue()
stop = threading.Event()
clock = time.monotonic
load_process = None


def command(*args):
    result = sp.run(args, capture_output=True, text=True, timeout=15)
    if result.returncode:
        raise RuntimeError(result.stderr.strip() or args[0])
    return result.stdout.strip()


def poll(key, delay, read):
    while not stop.is_set():
        try:
            events.put((key, read()))
        except Exception as exc:
            events.put((key, None))
            events.put(("error", f"{key} · {exc}"))
        stop.wait(delay)


def pods():
    data = json.loads(kube("get", "pods", "-l", "app.kubernetes.io/name=" + SERVICE,
                           "-o", "json"))
    result = {}
    for item in data["items"]:
        meta, status = item["metadata"], item["status"]
        ready = any(x["type"] == "Ready" and x["status"] == "True"
                    for x in status.get("conditions", []))
        state = "Удаление" if meta.get("deletionTimestamp") else (
            "Готов" if ready else "Запуск" if status["phase"] == "Running" else status["phase"])
        result[meta["name"]] = (state, item["spec"].get("nodeName", "—"))
    return result


def hpa():
    data = json.loads(kube("get", "hpa", SERVICE, "-o", "json"))
    spec, status = data["spec"], data.get("status", {})
    target = next(m["resource"]["target"]["averageUtilization"] for m in spec["metrics"]
                  if m.get("resource", {}).get("name") == "cpu")
    cpu = next((m["resource"]["current"].get("averageUtilization")
                for m in status.get("currentMetrics", []) if m.get("resource", {}).get("name") == "cpu"), None)
    return cpu, target, status.get("desiredReplicas", "?"), spec["maxReplicas"]


def nodes():
    return {name: (cpu, ram) for name, _, cpu, _, ram, *_ in
            (line.split() for line in kube("top", "nodes", "--no-headers").splitlines())}


def probe():
    return command("curl", "-sS", "-m", "4", "-o", os.devnull, "-w",
                   "%{http_code} %{time_total}", f"https://{host}/api/restaurants?lang=ru").split()


def action(key):
    global load_process
    try:
        if key == "d":
            command("./scripts/cloud/defense.sh", "delete-one")
            events.put(("done", "Запрос на удаление принят"))
            return
        kube("get", "hpa", SERVICE)
        kube("top", "pods", "-l", "app.kubernetes.io/name=" + SERVICE)
        if stop.is_set():
            return
        # Consume k6's CSV in memory. Count completed requests per UTC second.
        counts = collections.Counter()
        failed = total = 0
        with sp.Popen(["k6", "run", "--quiet", "--out", "csv=-", "-e", "LIVE_DEMO=1",
                       "-e", "BASE_URL=https://" + host, "scripts/cloud/load-test.js"],
                      stdout=sp.PIPE, stderr=sp.STDOUT, text=True,
                      env=dict(os.environ, K6_CSV_SAVE_INTERVAL="1s")) as proc:
            load_process = proc
            if stop.is_set():
                proc.terminate()
            try:
                last = ""
                for line in proc.stdout:
                    if stop.is_set():
                        break
                    if line.startswith("http_reqs,"):
                        second = int(line.split(",", 2)[1])
                        counts[second] += 1
                        total += 1
                        if counts[second] == 1:
                            events.put(("rate", (counts[second-1], total, failed)))
                    elif line.startswith("http_req_failed,"):
                        failed += int(float(line.split(",", 3)[2]))
                    elif "level=error" in line:
                        last = line.strip()
            finally:
                if proc.poll() is None and stop.is_set():
                    proc.terminate()
            code = proc.wait()
        if not total:
            raise RuntimeError(last or "k6 · нет запросов")
        events.put(("rate", (0, total, failed)))
        events.put(("done", f"k6 · код {code} · {total} запросов · {failed} ошибок"))
    except Exception as exc:
        events.put(("done", "Ошибка · " + str(exc)))


def thread(fn, *args):
    worker = threading.Thread(target=fn, args=args, daemon=True)
    worker.start()
    return worker


def spark(values, width):
    scale = max(max(values, default=0), 1)
    return "".join("▁▂▃▄▅▆▇█"[round(v * 7 / scale)] for v in list(values)[-width:])


def board(screen):
    try:
        c.curs_set(0)
    except c.error:
        pass
    screen.timeout(250)
    colors = [0] * 6
    if c.has_colors():
        c.use_default_colors()
        for i, fg in enumerate([c.COLOR_CYAN, c.COLOR_GREEN, c.COLOR_YELLOW,
                                c.COLOR_RED, c.COLOR_MAGENTA], 1):
            c.init_pair(i, fg, -1)
            colors[i] = c.color_pair(i)
    data, logs = {}, collections.deque(maxlen=7)
    latency, rates = collections.deque(maxlen=80), collections.deque(maxlen=120)
    total = failed = 0
    active = pending = ""
    started = deadline = 0
    worker = None
    for source, delay, read in [("HTTP", 1, probe), ("Pods", 2, pods), ("HPA", 3, hpa), ("Nodes", 6, nodes)]:
        thread(poll, source, delay, read)

    def log(text, color=1):
        logs.appendleft((time.strftime("%H:%M:%S ") + " ".join(text.split()), color))

    def put(y, x, text, color=0, bold=False):
        if y < height and x < width:
            screen.addnstr(y, x, text, width-x, colors[color] | (c.A_BOLD if bold else 0))

    try:
        while True:
            while not events.empty():
                key, value = events.get()
                old = data.get(key)
                if key == "HTTP":
                    total += 1
                    failed += int(not value or value[0] != "200")
                    if value:
                        latency.append(round(float(value[1])*1000))
                elif key == "Pods" and old and value is not None:
                    for name in old.keys() - value.keys():
                        log(f"Pod {name[-5:]} удалён", 3)
                    for name, (state, _) in value.items():
                        if name not in old or state != old[name][0]:
                            log(f"Pod {name[-5:]} · {state}", 2 if state == "Готов" else 3)
                elif key == "HPA" and old and value and value[2] != old[2]:
                    log(f"HPA · цель {old[2]} → {value[2]}", 5)
                elif key == "rate":
                    rates.append(value[0])
                elif key == "done":
                    active = ""
                    log(value, 4 if "Ошибка" in value or "код " in value and "код 0 " not in value else 2)
                elif key == "error":
                    log(value, 4)
                data[key] = value

            screen.erase()
            height, width = screen.getmaxyx()
            width -= 1
            compact = height < 23
            put(0, 0, "DÄMDI   /   EKS   ·   " + time.strftime("%H:%M:%S"), 1, True)
            put(1, 0, "Рестораны · " + host)
            put(2, 0, "─"*width, 1)
            http = data.get("HTTP")
            code = http[0] if http else "—"
            ms = f"{latency[-1]} мс" if http else "нет ответа" if total else "ожидание"
            put(3, 0, f"HTTP {code} {ms} Сбои {failed}/{total}", 4 if failed else 2 if http else 3, True)
            y = 4
            if not compact and width < 80:
                put(y, 0, "Отклик  " + spark(latency, width-9), 1)
                y += 1
            p = data.get("Pods")
            ready = sum(s == "Готов" for s, _ in (p or {}).values()) if p is not None else "?"
            cpu, target, desired, limit = data.get("HPA") or (None, "?", "?", "?")
            put(y, 0, f"Готово {ready}  →  HPA {desired}  /  макс. {limit}", 5, True)
            put(y+1, 0, f"CPU Pod  {cpu if cpu is not None else '—'}%   порог {target}%", 3 if cpu is not None and cpu > target else 1)
            y += 2
            if not compact and cpu is not None and width > 0:
                size = min(width, 40)
                filled = round(size * min(cpu/200, 1))
                bar = list("━"*filled + "─"*(size-filled))
                if size > 0:
                    bar[min(size-1, round(size*target/200))] = "┃"
                put(y, 0, "".join(bar), 3 if cpu > target else 1)
                y += 1
            node_map = data.get("Nodes") or {}
            ids = {n: i for i,n in enumerate(sorted(node_map), 1)}
            for name, (state, node) in sorted((p or {}).items())[:4]:
                put(y, 0, f"  {name[-5:]}   {state:<10}  узел {ids.get(node, '—')}", 2 if state == "Готов" else 3)
                y += 1
            if not node_map:
                put(y, 0, "Узлы · нет метрик", 3)
                y += 1
            for n, i in list(ids.items())[:3]:
                a, b = node_map[n]
                put(y, 0, f"Узел {i}    CPU {a:>4}    RAM {b:>4}", 1)
                y += 1
            rate, count, errors = data.get("rate", (0, 0, 0))
            label = f"k6  {int(clock()-started)}с" if active == "l" else "k6"
            put(y, 0, f"{label}  {rate} RPS  Ошибки {errors}/{count}" if count or active == "l" else "k6  ·  нагрузка выключена", 4 if errors else 5, True)
            y += 1
            if rates and not active:
                put(y-1, 0, f"k6 пик {max(rates)} RPS  Сбои {errors}/{count}".ljust(width), 4 if errors else 5, True)
            if rates and not compact and width < 80:
                put(y, 0, spark(rates, width), 5)
                y += 1
            if not compact and width < 80:
                put(y, 0, " СОБЫТИЯ " + "─"*width, 1, True)
                y += 1
            for text, color in (logs if width < 80 else []):
                if y >= height-2:
                    break
                put(y, 0, text, color)
                y += 1
            if clock() > deadline:
                pending = ""
            msg = {"d":"Удалить 1 Pod?", "l":"Запустить k6?"}.get(pending)
            put(height-2, 0, (msg+"  Y / Esc") if msg else "Удаление…" if active == "d" else
                "Q выход" if active else "D удалить  L k6  Q выход", 3 if pending else 1, True)
            put(height-1, 0, "L и D требуют подтверждения" if not active else "Q завершит наблюдение", 0)
            small = height < 17 or width < 31
            if small:
                screen.erase()
                put(0, 0, "Нужно 32×17 · Q выход", 3)
                pending = ""
            if width >= 80 and height >= 18:
                x = max(44, width // 2)
                for row in range(3, height-2):
                    put(row, x, "│" + " "*(width-x-1), 1)
                put(3, x+3, "ИСТОРИЯ  /  restaurant-service", 1, True)
                put(5, x+3, "Отклик · мс", 1)
                put(6, x+3, spark(latency, width-x-4), 2)
                put(8, x+3, "k6 · запросы/с", 5)
                put(9, x+3, spark(rates, width-x-4) or "Ожидание нагрузки", 5)
                put(11, x+3, "Последние события", 1, True)
                for i, (text, color) in enumerate(logs):
                    if 12+i < height-2:
                        put(12+i, x+3, text, color)
            screen.refresh()
            key = screen.getch()
            if key in (ord("q"), ord("Q"), 27) and not pending:
                break
            if key == -1 or key == c.KEY_RESIZE or active or small:
                continue
            ch = chr(key).lower() if 0 <= key < 128 else ""
            if ch == "y" and pending and clock() <= deadline:
                active, started = pending, clock()
                if active == "l":
                    rates.clear()
                    data.pop("rate", None)
                worker = thread(action, active)
                pending = ""
            else:
                pending = ch if ch in ("l", "d") else ""
                deadline = clock()+6
    finally:
        stop.set()
        if load_process is not None and load_process.poll() is None:
            load_process.terminate()
            try:
                load_process.wait(timeout=3)
            except sp.TimeoutExpired:
                load_process.kill()
        if worker:
            worker.join(timeout=5)


if __name__ == "__main__":
    ctx, host, server = sys.argv[1:]
    os.environ.update(BOARD_CONFIRM_PID=str(os.getpid()), BOARD_CONTEXT=ctx, BOARD_SERVER=server)
    def kube(*args):
        return command("kubectl", "--context", ctx, "-n", "damdi", "--request-timeout=8s", *args)
    try:
        c.wrapper(board)
    except KeyboardInterrupt:
        pass
