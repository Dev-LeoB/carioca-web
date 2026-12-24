FROM php:8.4-apache
RUN docker-php-ext-install pdo_mysql && a2enmod rewrite headers
WORKDIR /var/www
COPY docker/site.conf /etc/apache2/sites-available/000-default.conf
COPY docker/php.ini /usr/local/etc/php/conf.d/carioca.ini
COPY public/ public/
COPY src/ src/
COPY migrations/ migrations/
COPY docker/gateway.php /var/www/gateway.php
COPY --chmod=755 docker/start.sh /usr/local/bin/carioca-start
ENTRYPOINT ["carioca-start"]
CMD ["apache2-foreground"]
