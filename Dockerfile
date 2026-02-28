FROM node:20-alpine

WORKDIR /usr/src/app

# Install curl for healthcheck
RUN apk add --no-cache curl

# Copy package.json and package-lock.json
COPY package*.json ./

RUN npm install

# Copy application code
COPY . .

# Expose port
EXPOSE 8080

CMD ["node", "src/index.js"]
