package kz.damdi.restaurant.storage;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;

class S3CredentialsTest {

    @Test
    void staticKeyWhenConfigured() {
        var provider = S3Credentials.of("key", "secret");
        assertThat(provider).isInstanceOf(StaticCredentialsProvider.class);
        assertThat(provider.resolveCredentials().accessKeyId()).isEqualTo("key");
        assertThat(provider.resolveCredentials().secretAccessKey()).isEqualTo("secret");
    }

    @Test
    void platformRoleWhenNoKey() {
        // AWS: no key in the config; the default chain finds the pod's IAM role at the first call
        assertThat(S3Credentials.of("", "")).isInstanceOf(DefaultCredentialsProvider.class);
        assertThat(S3Credentials.of(null, null)).isInstanceOf(DefaultCredentialsProvider.class);
    }
}
