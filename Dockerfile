FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json server.js ./
COPY public ./public
RUN mkdir -p /data
ENV DATA_DIR=/data PORT=3000 COOKIE_SECURE=1
EXPOSE 3000
CMD ["node","server.js"]
