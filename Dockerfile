FROM node:22-bookworm-slim AS web
WORKDIR /src
COPY webapp/package.json webapp/package-lock.json ./webapp/
RUN npm ci --prefix webapp
COPY webapp ./webapp
RUN npm run build --prefix webapp

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json ./
COPY server/package.json server/package-lock.json ./server/
RUN npm ci --omit=dev --prefix server
COPY server ./server
COPY --from=web /src/webapp/dist ./webapp/dist
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD node -e "fetch('http://127.0.0.1:8080/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npm", "start"]
