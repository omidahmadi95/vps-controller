package ch.omidahmadi.vpscontroller.container;

/**
 * One row of the API answer. {@code label} is the German text for {@code state};
 * {@code stack} is the Compose project the container belongs to, or null when it has none.
 */
public record ContainerView(String name, String image, ContainerState state, String label, String detail,
                            String stack, String category) {

    static ContainerView of(String name, String image, ContainerState state, String detail, String stack) {
        return of(name, image, state, detail, stack, null);
    }

    static ContainerView of(String name, String image, ContainerState state, String detail, String stack,
                            String category) {
        return new ContainerView(name, image, state, state.label(), detail, stack, category);
    }

    ContainerView withCategory(String category) {
        return new ContainerView(name, image, state, label, detail, stack, category);
    }
}