package kz.damdi.restaurant.translation;

import java.util.UUID;
import jakarta.validation.Valid;
import kz.damdi.restaurant.translation.TranslationDto.Edit;
import kz.damdi.restaurant.translation.TranslationDto.Editor;
import kz.damdi.restaurant.config.CurrentUser;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/restaurants/{rid}/translations")
@PreAuthorize("hasAnyRole('ADMIN','RESTAURANT_OWNER')")
public class TranslationController {
    private final TranslationService translations;

    TranslationController(TranslationService translations) {
        this.translations = translations;
    }

    @GetMapping
    public Editor read(@PathVariable UUID rid, @AuthenticationPrincipal Jwt jwt) {
        return translations.read(rid, CurrentUser.from(jwt));
    }

    @PutMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void edit(@PathVariable UUID rid, @Valid @RequestBody Edit edit, @AuthenticationPrincipal Jwt jwt) {
        translations.edit(rid, edit, CurrentUser.from(jwt));
    }
}
