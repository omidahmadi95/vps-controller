package ch.omidahmadi.vpscontroller.check;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class FailureHintTest {

    @ParameterizedTest(name = "{0} / {1} -> {2}")
    @CsvSource(nullValues = "-", delimiter = '|', value = {
            "502 | HTTP 502 (erwartet 200-399)              | Proxy erreicht den Dienst dahinter nicht",
            "504 | -                                        | Proxy erreicht den Dienst dahinter nicht",
            "525 | HTTP 525 (erwartet 200-399)              | TLS zwischen Cloudflare und Server gescheitert",
            "522 | -                                        | Cloudflare erreicht den Server nicht",
            "403 | HTTP 403 (erwartet 200-399, 401)         | Zugriff verweigert",
            "418 | HTTP 418 (erwartet 200-399)              | -",
            "-   | Zeitüberschreitung nach 10 s             | Keine Antwort innerhalb der Frist",
            "-   | Keine Verbindung: UnresolvedAddressException | Name lässt sich nicht auflösen",
            "-   | Keine Verbindung: ConnectException       | Verbindung nicht aufgebaut",
            "-   | etwas Unbekanntes                        | -",
            "-   | -                                        | -",
    })
    void pointsOnlyWhereTheEvidenceDoes(Integer status, String error, String hint) {
        assertThat(FailureHint.of(status, error)).isEqualTo(hint);
    }
}
