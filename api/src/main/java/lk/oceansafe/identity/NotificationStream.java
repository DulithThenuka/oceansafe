package lk.oceansafe.identity;

import jakarta.annotation.PreDestroy;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Set;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/** Invalidation only. The client retrieves records through the usual role-scoped endpoints. */
@RestController
class NotificationStream implements WebMvcConfigurer {
    private final Set<SseEmitter> clients = ConcurrentHashMap.newKeySet();
    private final AtomicBoolean changed = new AtomicBoolean();
    private final ScheduledExecutorService timer = Executors.newSingleThreadScheduledExecutor();
    private int seconds;

    NotificationStream() {
        timer.scheduleWithFixedDelay(this::flush, 1, 1, TimeUnit.SECONDS);
    }

    @Override public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new HandlerInterceptor() {
            @Override public void afterCompletion(HttpServletRequest request, HttpServletResponse response,
                                                   Object handler, Exception error) {
                if (error == null && response.getStatus()/100 == 2 &&
                        Set.of("POST","PUT","PATCH","DELETE").contains(request.getMethod())) {
                    changed.set(true);
                }
            }
        }).addPathPatterns("/api/v1/**");
    }

    @GetMapping(value="/api/v1/notifications/stream", produces=MediaType.TEXT_EVENT_STREAM_VALUE)
    SseEmitter subscribe(HttpServletResponse response) throws IOException {
        response.setHeader("Cache-Control", "no-store");
        response.setHeader("X-Accel-Buffering", "no");
        var client = new SseEmitter(300_000L);
        client.onCompletion(() -> clients.remove(client));
        client.onTimeout(() -> clients.remove(client));
        client.onError(error -> clients.remove(client));
        client.send(SseEmitter.event().name("ready").data("1").reconnectTime(4000));
        clients.add(client);
        return client;
    }

    private void flush() {
        boolean refresh = changed.getAndSet(false);
        if (!refresh && ++seconds < 20) return;
        seconds = 0;
        for (var client : clients) {
            try {
                client.send(refresh ? SseEmitter.event().name("refresh").data("1") :
                                      SseEmitter.event().comment("keepalive"));
            } catch (IOException | RuntimeException disconnected) {
                clients.remove(client);
            }
        }
    }

    @PreDestroy void stop() {
        timer.shutdownNow();
        clients.forEach(SseEmitter::complete);
        clients.clear();
    }
}
