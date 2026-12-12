package kz.damdi.restaurant.storage;

import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.AwsCredentialsProvider;
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;

/**
 * Where the S3 clients get their credentials from.
 * <ul>
 *   <li>{@code S3_ACCESS_KEY} set (MinIO locally, Yandex Object Storage): that static key pair.</li>
 *   <li>{@code S3_ACCESS_KEY} empty (AWS): the SDK's default chain, which finds the role the platform
 *       gives this container (EKS Pod Identity, ECS task role, EC2 instance profile) or AWS_* env vars.
 *       No key is stored anywhere. Credentials are looked up lazily, on the first S3 call.</li>
 * </ul>
 */
final class S3Credentials {

    private S3Credentials() {
    }

    static AwsCredentialsProvider of(String accessKey, String secretKey) {
        if (accessKey == null || accessKey.isBlank()) {
            return DefaultCredentialsProvider.builder().build();
        }
        return StaticCredentialsProvider.create(AwsBasicCredentials.create(accessKey, secretKey));
    }
}
