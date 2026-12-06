# odoo:20.0 + Thai fonts so PDF reports print Thai instead of boxes.
FROM odoo:20.0
USER root
RUN apt-get update \
 && apt-get install -y --no-install-recommends fonts-thai-tlwg \
 && fc-cache -f \
 && apt-get clean && rm -rf /var/lib/apt/lists/*
USER odoo
