package kz.damdi.courier.storage;

import kz.damdi.courier.config.DamdiProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class StorageConfig {

    @Bean
    FileStorage fileStorage(DamdiProperties props) {
        return new S3FileStorage(props.storage());
    }
}
