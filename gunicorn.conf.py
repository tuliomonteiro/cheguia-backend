import multiprocessing
import os

bind = "0.0.0.0:{}".format(os.getenv("PORT", "8000"))

# 2 workers per CPU core is a safe starting point for I/O-bound Django apps.
# A worker reaches ~125 MB RSS once a chat request pulls in langchain/openai,
# so the CPU-derived default needs capping on small instances: a 512 MB host
# fits 2 workers, not the 9 a 4-CPU box would otherwise start.
workers = int(os.getenv("WEB_CONCURRENCY", min(multiprocessing.cpu_count() * 2 + 1, 9)))
worker_class = "sync"

# Must exceed the longest expected AI response time (OpenAI timeout = 30s)
timeout = 120
keepalive = 5
graceful_timeout = 30

# Log to stdout/stderr so Docker captures everything
accesslog = "-"
errorlog = "-"
loglevel = "info"
access_log_format = '%(h)s "%(r)s" %(s)s %(b)s %(D)sµs'
