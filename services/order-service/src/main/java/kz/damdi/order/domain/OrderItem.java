package kz.damdi.order.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;

/** One line of an order. Name and price are copied at order time, so later menu edits do not change past orders. */
@Entity
@Table(name = "order_items")
public class OrderItem {

    @Id
    private UUID id;
    @Column(name = "menu_item_id")
    private UUID menuItemId;
    private String name;
    @Column(name = "unit_price_minor")
    private long unitPriceMinor;
    private int quantity;

    protected OrderItem() {
    }

    public OrderItem(UUID menuItemId, String name, long unitPriceMinor, int quantity) {
        if (quantity <= 0) {
            throw new IllegalArgumentException("Quantity must be positive");
        }
        this.id = UUID.randomUUID();
        this.menuItemId = menuItemId;
        this.name = name;
        this.unitPriceMinor = unitPriceMinor;
        this.quantity = quantity;
    }

    public long lineTotalMinor() {
        return unitPriceMinor * quantity;
    }

    public UUID getId() { return id; }
    public UUID getMenuItemId() { return menuItemId; }
    public String getName() { return name; }
    public long getUnitPriceMinor() { return unitPriceMinor; }
    public int getQuantity() { return quantity; }
}
