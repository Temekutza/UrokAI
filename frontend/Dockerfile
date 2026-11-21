FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG VITE_MATERIAL_ADAPTATION_MODE=api
ENV VITE_MATERIAL_ADAPTATION_MODE=$VITE_MATERIAL_ADAPTATION_MODE
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
