# Spike only (round 4). A minimal OpenAI-style /v1/chat/completions over mlx-lm, so jobs.ts can send
# MLX the exact requests it sends llama-server, and each answer comes back with MLX's own timings
# (prompt and generation tokens/s, peak memory). Temperature 0 (greedy). MLX has no grammar-constrained
# output by default: response_format is ignored, like mlx_lm.server does. With --grammar it is
# honoured through XGrammar's MLX logits processor (what mlx-swift-structured wraps in Swift). chat_template_kwargs
# {enable_thinking: false} also closes the thought channel (below), like --reasoning-budget 0.
#
#   python spikes/medgemma-on-device/mlx_server.py --model <mlx dir> --port 8297
import argparse, json, time
from http.server import BaseHTTPRequestHandler, HTTPServer

import mlx.core as mx
from mlx_lm import load, stream_generate
from mlx_lm.sample_utils import make_sampler

ap = argparse.ArgumentParser()
ap.add_argument('--model', required=True)
ap.add_argument('--port', type=int, default=8297)
ap.add_argument('--grammar', action='store_true', help='honour response_format json_schema with XGrammar')
args = ap.parse_args()

t0 = time.time()
model, tok = load(args.model)
mx.eval(model.parameters())
# generation_config.json lists <turn|> (id 106) as an end token; mlx-lm 0.32 stops only at <eos>
# unless told, and the model then writes past its answer until max_tokens.
tok.add_eos_token('<turn|>')
COMPILER = None
if args.grammar:
    import xgrammar
    from transformers import AutoTokenizer
    from xgrammar.kernels.apply_token_bitmask_mlx import apply_token_bitmask_mlx

    hf_tok = AutoTokenizer.from_pretrained(args.model)
    vocab = model.language_model.model.embed_tokens.weight.shape[0] if hasattr(model, 'language_model') else None
    info = xgrammar.TokenizerInfo.from_huggingface(hf_tok, vocab_size=vocab, stop_token_ids=[1, 106])
    COMPILER = xgrammar.GrammarCompiler(info)

    class GrammarProcessor:
        # As in xgrammar/contrib/mlxlm.py: mask every token the JSON schema doesn't allow next.
        def __init__(self, compiled):
            self.matcher = xgrammar.GrammarMatcher(compiled)
            self.vocab = compiled.tokenizer_info.vocab_size
            self.bitmask = xgrammar.allocate_token_bitmask(1, self.vocab)
            self.started = False

        def __call__(self, tokens, logits):
            if self.started and not self.matcher.is_terminated():
                self.matcher.accept_token(tokens[-1].item())
            self.started = True
            if self.matcher.is_terminated():
                return logits
            self.matcher.fill_next_token_bitmask(self.bitmask)
            return apply_token_bitmask_mlx(mx.array(self.bitmask.numpy()), logits, self.vocab)

LOAD = {'load_s': round(time.time() - t0, 2), 'active_gb': round(mx.get_active_memory() / 1e9, 2)}
print('loaded', LOAD, flush=True)


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps({'status': 'ok', **LOAD}).encode())

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['content-length'])))
        kw = body.get('chat_template_kwargs') or {}
        prompt = tok.apply_chat_template(body['messages'], add_generation_prompt=True, tokenize=False, **kw)
        if kw.get('enable_thinking') is False:
            # MedGemma 2 opens a thought channel even with thinking off (its template only drops the
            # <|think|> switch). llama-server's --reasoning-budget 0 closes the channel at once;
            # here the empty channel is written into the prompt, which does the same.
            prompt += '<|channel>thought<channel|>'
        # json_start: a cheap stand-in for grammar-constrained output, small enough to copy into
        # Swift: the reply is started with '{' in the prompt, and generation stops as soon as that
        # object closes. Nothing forces the keys or the list; the shared readers check those.
        json_start = bool(body.get('json_start'))
        if json_start:
            prompt += '{'
        mx.reset_peak_memory()
        text, last, first = ('{' if json_start else ''), None, None
        depth, in_string, escaped = (1 if json_start else 0), False, False
        t = time.time()
        procs = None
        rf = body.get('response_format') or {}
        if COMPILER is not None and rf.get('type') == 'json_schema':
            procs = [GrammarProcessor(COMPILER.compile_json_schema(json.dumps(rf['json_schema']['schema'])))]
        for r in stream_generate(model, tok, prompt=prompt, max_tokens=body.get('max_tokens', 256), sampler=make_sampler(temp=0.0), logits_processors=procs):
            if first is None:
                first = time.time() - t
            text += r.text
            last = r
            if json_start:
                for ch in r.text:
                    if in_string:
                        if escaped:
                            escaped = False
                        elif ch == '\\':
                            escaped = True
                        elif ch == '"':
                            in_string = False
                    elif ch == '"':
                        in_string = True
                    elif ch == '{':
                        depth += 1
                    elif ch == '}':
                        depth -= 1
                if depth <= 0:
                    text = text[: text.rfind('}') + 1]
                    break
        out = {
            'model': args.model,
            'choices': [{'message': {'role': 'assistant', 'content': text}, 'finish_reason': last.finish_reason}],
            'usage': {'prompt_tokens': last.prompt_tokens, 'completion_tokens': last.generation_tokens},
            'timings': {
                'first_token_ms': round(first * 1000),
                'prompt_per_second': round(last.prompt_tps, 1),
                'predicted_per_second': round(last.generation_tps, 1),
                'peak_gb': round(last.peak_memory, 2),
            },
        }
        data = json.dumps(out, ensure_ascii=False).encode()
        self.send_response(200)
        self.send_header('content-type', 'application/json')
        self.send_header('content-length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)


HTTPServer(('127.0.0.1', args.port), H).serve_forever()
