FROM php:8.4-apache
RUN docker-php-ext-install pdo_mysql && a2enmod rewrite headers
WORKDIR /var/www
COPY docker/site.conf /etc/apache2/sites-available/000-default.conf
COPY docker/php.ini /usr/local/etc/php/conf.d/carioca.ini
COPY public/ public/
COPY src/ src/
COPY migrations/ migrations/
RUN printf "#!/bin/sh\nset -e\nphp /var/www/src/migrate.php\nexec docker-php-entrypoint \"\$@\"\n" > /usr/local/bin/carioca-start && chmod +x /usr/local/bin/carioca-start
ENTRYPOINT ["carioca-start"]
CMD ["apache2-foreground"]
