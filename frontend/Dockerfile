FROM node:26.14.0-alpine AS build
WORKDIR /app
COPY package*.json ./
# No CUDA download for onnxruntime-node: the image builds static files only.
ENV ONNXRUNTIME_NODE_INSTALL=skip
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:1.30.8-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
