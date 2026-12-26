# Stage 1: Build the React application
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files and install dependencies
COPY package*.json ./
RUN npm ci

# Copy the rest of the application code
COPY . .

# Opt-in build flag for dev-only trial reset tools (fail-closed: false by default)
ARG VITE_ENABLE_TRIAL_DEV_TOOLS=false
ENV VITE_ENABLE_TRIAL_DEV_TOOLS=${VITE_ENABLE_TRIAL_DEV_TOOLS}

# Build the application for production
RUN npm run build

# Stage 2: Serve the application with Nginx
FROM nginx:alpine

# Copy the custom Nginx configuration
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy the built assets from the builder stage
COPY --from=builder /app/dist /usr/share/nginx/html

# Expose port 80
EXPOSE 80

# Start Nginx
CMD ["nginx", "-g", "daemon off;"]
