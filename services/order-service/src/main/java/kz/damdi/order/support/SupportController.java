package kz.damdi.order.support;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.Map;
import java.util.UUID;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.support.SupportDtos.AdminConversationDto;
import kz.damdi.order.support.SupportDtos.ConversationDto;
import kz.damdi.order.support.SupportDtos.Inbox;
import kz.damdi.order.support.SupportDtos.NewMessage;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Tag(name = "Support chat")
public class SupportController {

    private final SupportService service;

    public SupportController(SupportService service) {
        this.service = service;
    }

    @GetMapping("/api/support/conversation")
    @PreAuthorize("hasAnyRole('CUSTOMER','COURIER')")
    @Operation(summary = "The customer's support conversation (id null before the first message)")
    public ConversationDto mine(@AuthenticationPrincipal Jwt jwt) {
        return service.myConversation(CurrentUser.from(jwt).userId());
    }

    @PostMapping("/api/support/messages")
    @PreAuthorize("hasAnyRole('CUSTOMER','COURIER')")
    @Operation(summary = "Send a message (max 1000 chars). Waits for the bot's answer (up to ~20 s) and returns "
        + "the whole conversation. 429 more than 10 a minute or 100 a day")
    public ConversationDto send(@Valid @RequestBody NewMessage message, @AuthenticationPrincipal Jwt jwt) {
        CurrentUser user = CurrentUser.from(jwt);
        return service.send(user.userId(), message.text(), message.requestId(), user.is("COURIER"));
    }

    @GetMapping("/api/admin/support")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Conversations, waiting for an operator first; counts per status and the waiting count")
    public Inbox inbox(@RequestParam(required = false) ConversationStatus status,
                       @RequestParam(defaultValue = "0") int page,
                       @RequestParam(defaultValue = "20") int size) {
        return service.inbox(status, page, size);
    }

    @GetMapping("/api/admin/support/waiting")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "How many conversations wait for an operator (the nav badge)")
    public Map<String, Long> waiting() {
        return Map.of("waiting", service.waitingCount());
    }

    @GetMapping("/api/admin/support/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public AdminConversationDto conversation(@PathVariable UUID id) {
        return service.conversation(id);
    }

    @PostMapping("/api/admin/support/{id}/messages")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Answer as an operator; the conversation becomes HUMAN (the bot stays silent)")
    public AdminConversationDto reply(@PathVariable UUID id, @Valid @RequestBody NewMessage message,
                                      @AuthenticationPrincipal Jwt jwt) {
        return service.reply(id, message.text(), CurrentUser.from(jwt).userId(), message.requestId());
    }

    @PostMapping("/api/admin/support/{id}/hand-back")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Hand the conversation back to the bot")
    public AdminConversationDto handBack(@PathVariable UUID id, @AuthenticationPrincipal Jwt jwt) {
        return service.handBack(id, CurrentUser.from(jwt).userId());
    }
}
