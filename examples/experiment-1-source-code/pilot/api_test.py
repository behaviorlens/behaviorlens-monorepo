from openai import OpenAI

client = OpenAI(timeout=60.0, max_retries=0)

response = client.responses.create(
    model="gpt-6-luna",
    input="Reply with exactly: API OK",
    max_output_tokens=100,
    store=False
)

print("Model:", response.model)
print("Cevap:", response.output_text)
print("Input tokens:", response.usage.input_tokens)
print("Output tokens:", response.usage.output_tokens)
