# LLM Bench

Benchmark / stats / performance dashboard for any OpenAI-compatible LLM server (llama.cpp, Ollama, vLLM, LM Studio, hosted APIs).
Quality suites, speed, and energy per token (GPU watts) for each model, with every prompt, response and timing stored in SQLite.

![LLM Bench dashboard: leaderboard, capability profile, speed vs quality and recent runs](prez.png)

## 1. Set up the app

Requirements: Node.js 22+ (uses the built-in `node:sqlite`), npm, and Python 3 (the `code` suite runs model-generated Python locally).

    git clone https://github.com/AICityAU/llmbench.git && cd llmbench
    npm install
    npm run build && npm start      # UI + API on http://127.0.0.1:7878
    npm run dev                     # development: hot reload, UI on :5173, API on :7878

If `npm run build` says `vite: not found`, run `npm rebuild`.

Environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `7878` | API / UI port |
| `HOST` | `127.0.0.1` | Bind address (`0.0.0.0` to expose on the LAN; the app has no login, see section 4) |
| `LLMBENCH_DATA` | `./data` | Folder of the SQLite database (`llmbench.sqlite`) |
| `LLAMA_SERVER` | `/opt/llama.cpp/build/bin/llama-server` | llama-server binary used to launch a local GGUF |
| `LLMBENCH_MODEL_DIRS` | | Extra GGUF folders, colon-separated |
| `LLMBENCH_DISABLE_LAUNCH` | | `1` disables launching llama-server from the UI (use it in production) |

## 2. Start the servers

LLM Bench only talks to servers that are already running. Start the LLM server(s) first, then add them in the UI.

**Ollama** (default port `11434`). Reasoning models need a big context, and runs below ~18k tokens are refused:

    OLLAMA_CONTEXT_LENGTH=32768 OLLAMA_HOST=0.0.0.0 ollama serve

**llama.cpp** (`llama-server`, default port `8080`). The context is per slot as reported by `/props`; with 4 parallel slots use a large `-c`:

    llama-server -m model.gguf --host 0.0.0.0 --port 8080 -c 65536 --parallel 4

**Connect them in the UI**: *Add model* > *Connect a server*, enter the base URL (for example `http://10.1.3.10:11434`). All its models are imported. You can also add a model id by hand, or pick a local GGUF and let LLM Bench launch a managed llama-server (not available when `LLMBENCH_DISABLE_LAUNCH=1`).
If LLM Bench runs on another machine than the LLM server (for example on webserv), the server must be reachable from that machine and listen on a non-loopback address.

## 3. Power sampler (optional: energy per token)

`server/powerd.mjs` is a tiny HTTP sampler that reports the GPU power draw. It must run **on the machine that holds the GPU(s)** that run the model (not necessarily where LLM Bench runs). It needs only Node.js (no `npm install`) and has a single endpoint, `GET /power`, returning `{"watts": 41.2, "gpus": [{"name": "...", "watts": 41.2}]}`. All GPUs of the host are summed. It answers 503 if it finds no GPU.

- **NVIDIA**: read with `nvidia-smi` (must be in the `PATH`).
- **AMD**: read from sysfs (`/sys/class/drm/card*/device/hwmon/*/power1_average`, else `power1_input`). No ROCm tools needed.

**Start it** (ad hoc, in a terminal; Ctrl+C when you are done, no service needed):

    scp server/powerd.mjs user@gpu-host:~/     # once
    node powerd.mjs                            # on the GPU host, port 7879
    PORT=7880 node powerd.mjs                  # another port

It listens on all interfaces. Open the port in the GPU host's firewall for the machine running LLM Bench if needed.

**Check it**, from the GPU host and **from the machine that runs LLM Bench** (that machine polls it, not your browser):

    curl http://gpu-host:7879/power            # idle is typically 20-60 W

**Tell LLM Bench where it is**, per server (set it on every endpoint that shares the GPU host, for example both Ollama and llama.cpp): *Add model* > *Connect a server* > the `⚡ power URL` button on the server row > `http://gpu-host:7879`. This is stored in the database of the LLM Bench instance you use. A local copy and a production instance have separate settings.

**Measure**: on a run page click **Measure energy** (**Re-measure energy** once measured). It measures only energy and does not rerun unfinished tests. Existing results are kept, so old runs never need to be redone. To include it in a new run, tick "Energy per token" in the run dialog.
Per run, in about a minute, it measures four steps while polling `/power` every 400 ms and integrating watts over time:

| Step | What |
|---|---|
| `idle` | 6 s with the model loaded and no request (baseline) |
| `decode` | one stream, 512 tokens |
| `prefill-4k` | 3 prompts of ~4k tokens (only if the context allows it) |
| `parallel` | up to 4 simultaneous streams, 256 tokens each |

Results are **net of idle** (energy above the baseline) and shown as **Wh per 1000 tokens** (1 J/token = 0.278 Wh/1k tokens), together with average and peak watts, on model cards, in the model drawer, in Compare and on the run page.

**Tips and limits**
- Nothing else should use the GPU during a measurement, and the model must run on that GPU (CPU offload or a model split across hosts is under-measured).
- Steps are short (a few seconds): good to compare models, coarse in absolute terms, especially prefill.
- Watts alone do not rank models: energy is power x time. A slow low-power model can cost more per token than a fast high-power one, and reasoning models spend many tokens per answer.
- If the sampler is missing or unreachable, the run page shows a red error line ("no power_url on this endpoint" or "power sampler unreachable").

## 4. Login (create a user)

The app has **no login of its own**: it executes model-generated Python and calls your LLM backends, so it must never be exposed directly. On webserv, access control is **Apache Basic authentication** (vhost `/etc/apache2/sites-available/llmbench.conf`, password file `/etc/apache2/llmbench.htpasswd`). Users are managed on webserv:

    # add a user (asks for the password; add -b to pass it on the command line)
    sudo htpasswd /etc/apache2/llmbench.htpasswd alice

    # change a password: same command on an existing user
    sudo htpasswd /etc/apache2/llmbench.htpasswd alice

    # remove a user
    sudo htpasswd -D /etc/apache2/llmbench.htpasswd alice

    # list users
    sudo cut -d: -f1 /etc/apache2/llmbench.htpasswd

Changes apply immediately, no Apache reload is needed. Do **not** use `-c` (it recreates the file and deletes every existing user); it is only for the very first user on a new install:

    sudo htpasswd -c /etc/apache2/llmbench.htpasswd alice

On a new machine, enable Basic auth in the vhost with:

    <Location />
        AuthType Basic
        AuthName "llmbench"
        AuthUserFile /etc/apache2/llmbench.htpasswd
        Require valid-user
    </Location>

then `sudo a2enmod auth_basic authn_file && sudo systemctl reload apache2`. Keep the app bound to `127.0.0.1` (`HOST`) so that Apache is the only way in. Basic auth sends the password in clear text: serve it over HTTPS only.

## Suites (server/suites)
speed (TTFT, decode t/s, prefill t/s @1k/4k/8k, 4-way parallel) · math · logic · trace (execution traces) · code (Python executed vs unit tests)
· ifeval (verifiable constraints) · json extraction · tool calling · long-context needle · energy (opt-in, GPU watts per token).
All auto-graded (speed and energy are measurements, never scored); every prompt, response, reasoning trace and timing is stored in SQLite (`data/llmbench.sqlite`).
To add a suite: create items `{id, title, messages, grade(res)}` in `server/suites` and register it in `suites/index.mjs`.

## Archiving and removing models
In a model's drawer, **Archive** hides it from the list but keeps every run and result (use it when you uninstall a model); the *Archived* filter shows it again with **Restore**. **Remove** deletes the model and all its results.

Note: the code suite executes model-generated Python locally (temp dir, 15 s timeout, stripped env), with no real sandbox.

## License

Apache License 2.0, see [LICENSE](LICENSE).
