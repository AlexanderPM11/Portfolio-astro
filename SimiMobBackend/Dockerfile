# API ASP.NET Core (SimiMobBackend). Sin puertos publicados: solo se alcanza por la red de Docker.
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY src/SimiMobBackend.Api/SimiMobBackend.Api.csproj src/SimiMobBackend.Api/
RUN dotnet restore src/SimiMobBackend.Api/SimiMobBackend.Api.csproj
COPY src/SimiMobBackend.Api src/SimiMobBackend.Api
RUN dotnet publish src/SimiMobBackend.Api/SimiMobBackend.Api.csproj -c Release -o /out --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0-alpine AS runtime
WORKDIR /app
COPY --from=build /out .
# Npgsql busca la libreria Kerberos al conectar; sin ella escribe un aviso en el log.
RUN apk add --no-cache krb5-libs
# Carpeta de archivos subidos (volumen) con permisos para el usuario sin privilegios.
RUN mkdir -p /data/uploads && chown -R $APP_UID /data
ENV ASPNETCORE_URLS=http://+:8080 \
    ASPNETCORE_ENVIRONMENT=Production \
    Storage__Path=/data/uploads
USER $APP_UID
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
ENTRYPOINT ["dotnet", "SimiMobBackend.Api.dll"]