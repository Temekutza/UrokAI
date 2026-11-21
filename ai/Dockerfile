FROM python:3.12-slim

WORKDIR /app
COPY pyproject.toml ./
RUN pip install --no-cache-dir \
    "fastapi[standard]>=0.163.1" \
    "httpx>=0.28.1" \
    "pillow>=11.0.0" \
    "pypdf>=5.0.0" \
    "pypdfium2>=5.0.0" \
    "python-docx>=1.1.2" \
    "python-pptx>=1.0.2" \
    "openai>=1.60.0"
COPY src ./src
COPY prompts ./prompts
EXPOSE 8100
CMD ["uvicorn", "main:app", "--app-dir", "src", "--host", "0.0.0.0", "--port", "8100"]
