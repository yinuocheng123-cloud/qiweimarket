FROM python:3.12-slim-bookworm@sha256:34386ef0cb081344d7ec1c103ba398e6e9f64e9ab3a1509accc92a4e24a07258

ARG SOURCE_REVISION
ARG REVIEW_VERSION
COPY requirements.lock /tmp/requirements.lock
RUN python3 -m pip install --no-cache-dir --requirement /tmp/requirements.lock \
    && mkdir -p /usr/local/marketclaw-datazone /mnt/data/marketclaw-events \
    && chmod 0700 /mnt/data/marketclaw-events \
    && printf '%s\n' "$SOURCE_REVISION" > /usr/local/marketclaw-datazone/SOURCE_REVISION \
    && printf '%s\n' "$REVIEW_VERSION" > /usr/local/marketclaw-datazone/REVIEW_VERSION \
    && chmod 0444 /usr/local/marketclaw-datazone/SOURCE_REVISION /usr/local/marketclaw-datazone/REVIEW_VERSION \
    && rm -f /tmp/requirements.lock

COPY vendor/wwspecapisdk.py312.so /usr/local/marketclaw-datazone/wwspecapisdk.so
COPY src/core.py src/program.py src/knowledge_copy.py start.sh /usr/local/marketclaw-datazone/
COPY config /usr/local/marketclaw-datazone/config
COPY tests /tmp/marketclaw-datazone-tests

RUN chmod 0555 /usr/local/marketclaw-datazone/start.sh \
    && chmod 0444 /usr/local/marketclaw-datazone/knowledge_copy.py /usr/local/marketclaw-datazone/core.py /usr/local/marketclaw-datazone/program.py /usr/local/marketclaw-datazone/wwspecapisdk.so \
    && python3 -m compileall -q /usr/local/marketclaw-datazone \
    && PYTHONPATH=/usr/local/marketclaw-datazone python3 -c "import wwspecapisdk; import program" \
    && PYTHONPATH=/usr/local/marketclaw-datazone python3 -m unittest discover -s /tmp/marketclaw-datazone-tests \
    && rm -rf /tmp/marketclaw-datazone-tests /usr/local/marketclaw-datazone/__pycache__

EXPOSE 8080
CMD ["/usr/local/marketclaw-datazone/start.sh"]
