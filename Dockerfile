FROM node:22-alpine AS ui
WORKDIR /ui
COPY web/ .
RUN npm install --no-audit --no-fund && npm run build
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app
COPY api/ .
COPY --from=ui /ui/dist src/main/resources/static
RUN mvn -B package
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /app/target/oceansafe-1.0.0.jar app.jar
USER 10001
EXPOSE 8080
ENTRYPOINT ["java","-jar","app.jar"]
