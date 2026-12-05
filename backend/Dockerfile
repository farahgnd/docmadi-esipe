# Service d'analyse du risque (C3). Image Python 3.12 légère.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Code du moteur seulement (pas les CSV, les tests ni les sorties)
COPY backend_anomalies ./backend_anomalies
COPY service.py ./

# Pas de root dans le conteneur
RUN useradd --system --uid 10001 moteur
USER moteur

EXPOSE 8000

CMD ["uvicorn", "service:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
