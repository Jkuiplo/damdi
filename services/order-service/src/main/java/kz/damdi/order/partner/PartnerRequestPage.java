package kz.damdi.order.partner;

import java.util.Map;
import kz.damdi.order.api.dto.PageDto;

/** One page of requests plus how many there are per status (for the tabs and the nav badge). */
public record PartnerRequestPage(PageDto<PartnerRequestDto> requests, Map<String, Long> counts) {
}
