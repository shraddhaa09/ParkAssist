# syntax=docker/dockerfile:1

FROM eclipse-temurin:25-jdk AS build
WORKDIR /app

COPY .mvn/ .mvn/
COPY mvnw pom.xml ./
RUN chmod +x mvnw && ./mvnw dependency:go-offline -B

COPY src/ src/
RUN ./mvnw package -DskipTests -B \
    && java -Djarmode=tools -jar target/*.jar extract --destination extracted

FROM eclipse-temurin:25-jre
WORKDIR /app

RUN groupadd --system parkassist && useradd --system --gid parkassist --create-home parkassist
USER parkassist

COPY --from=build /app/extracted/ ./

ENV PORT=8080
# Tuned for 512 MB RAM / 0.15 CPU (Render free tier):
# - MaxRAMPercentage=55.0 (~281 MB heap) leaves ~230 MB for Metaspace, CodeCache, threads, and native memory.
# - UseSerialGC avoids background GC thread contention on 0.15 CPU.
# - MaxMetaspaceSize=128m, ReservedCodeCacheSize=48m, and Xss256k cap non-heap memory growth.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=55.0 -XX:InitialRAMPercentage=25.0 -XX:+UseSerialGC -XX:MaxMetaspaceSize=128m -XX:ReservedCodeCacheSize=48m -Xss256k -XX:+ExitOnOutOfMemoryError -Djava.security.egd=file:/dev/urandom"

EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/backend-0.0.1-SNAPSHOT.jar"]
