# The builder supplies a pinned Python 3 OCI image as the named context "base".
FROM base
WORKDIR /app
COPY server.py .
USER 65532:65532
EXPOSE 8080
CMD ["python", "-I", "-B", "server.py"]
