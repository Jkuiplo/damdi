package kz.damdi.restaurant.audit;

/** What can show up in restaurant-service's audit log. */
public enum AuditAction {
    TRANSLATION_UPDATED,
    RESTAURANT_CREATED,
    RESTAURANT_UPDATED,        // details.fields = names of the changed fields
    RESTAURANT_ACTIVATED,
    RESTAURANT_DEACTIVATED,
    RESTAURANT_PAUSED,         // owner's "closed right now"
    RESTAURANT_RESUMED,
    OPENING_HOURS_CHANGED,
    CATEGORY_CREATED,
    CATEGORY_UPDATED,
    CATEGORY_DELETED,
    ITEM_CREATED,
    ITEM_UPDATED,              // details.fields; details.priceFrom/priceTo when the price changed
    ITEM_DELETED,
    ITEM_SOLD_OUT,             // stop list
    ITEM_BACK_IN_STOCK,
    IMAGE_CHANGED,             // target RESTAURANT or MENU_ITEM; details.name
    IMAGE_REMOVED
}
