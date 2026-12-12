# ---- build stage: compile with the Maven wrapper (same Maven version everywhere) ----
FROM eclipse-temurin:21-jdk-alpine AS build
WORKDIR /src
COPY .mvn .mvn
COPY mvnw pom.xml ./
# Download dependencies first so they are cached while only source code changes.
RUN ./mvnw -B -q dependency:go-offline
COPY src src
RUN ./mvnw -B -q package -DskipTests \
 && java -Djarmode=tools -jar target/app.jar extract --layers --launcher --destination /extracted

# ---- runtime stage: small JRE image, non-root user ----
FROM eclipse-temurin:21-jre-alpine
# Security fixes released after the base image was built (the ECR scan / CI gate checks this).
RUN apk upgrade --no-cache
# Fixed numeric ids: Kubernetes can only verify "not root" (runAsNonRoot) for a numeric USER.
RUN addgroup -S -g 10001 damdi && adduser -S -u 10001 -G damdi damdi
WORKDIR /app
# Layers ordered from least to most frequently changed (better image caching).
COPY --from=build /extracted/dependencies/ ./
COPY --from=build /extracted/spring-boot-loader/ ./
COPY --from=build /extracted/snapshot-dependencies/ ./
COPY --from=build /extracted/application/ ./
USER 10001:10001
EXPOSE 8080 8081
# Heap is sized from the container memory limit, not host memory. Flags are set here
# (not via JAVA_TOOL_OPTIONS) so the JVM prints no non-JSON notice to the logs.
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-XX:+ExitOnOutOfMemoryError", \
            "org.springframework.boot.loader.launch.JarLauncher"]
