from huggingface_hub import HfApi
api = HfApi()
def search(author, terms):
    for t in terms:
        try:
            ms = list(api.list_models(author=author, search=t, limit=40))
        except Exception as e:
            print("ERR", author, t, e); continue
        for m in ms:
            print(author, "|", t, "|", m.id)
search("litert-community", ["granite", "Granite", "gemma-4", "Gemma-4"])
search("mlx-community", ["granite-4", "granite-3.3-2b", "gemma-4-E2B", "gemma-4-E4B"])
search("software-mansion", ["granite", "gemma"])
search("ibm-granite", ["litert", "onnx", "mlx", "pte"])
search("onnx-community", ["granite-4"])
search("google", ["gemma-4-E2B", "gemma-4-E4B"])
